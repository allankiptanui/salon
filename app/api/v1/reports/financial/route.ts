import { admin } from '@/lib/supabase/admin';
import { fail, guard } from '@/lib/api';
import { rangeQuery } from '@/lib/salon-schemas';
import { dayRange } from '@/lib/salon/staff';
import { toCsv } from '@/lib/salon/csv';
import { classifyPaymentAmounts, calculateOutstandingBalance } from '@/lib/salon/finance';

const MAX_ROWS=10000;
type Row={date:string;type:string;reference:string;branch:string;appointment:string;staff:string;gross:number;discount:number;net:number;collections:number;cashIn:number;cashOut:number;refundAmount:number;status:string;detail:string};

export async function GET(req:Request){
  const g=await guard('reports:view',{limit:8});
  if('res' in g)return g.res;
  const url=new URL(req.url);
  const parsed=rangeQuery.safeParse(Object.fromEntries(url.searchParams));
  if(!parsed.success)return fail(400,'invalid_range','Choose a valid date range of up to 366 days.');
  const branch=url.searchParams.get('branch')??'';
  const staff=url.searchParams.get('staff')??'';
  const service=url.searchParams.get('service')??'';
  const provider=url.searchParams.get('provider')??'';
  const status=url.searchParams.get('status')??'';
  const type=url.searchParams.get('type')??'all';
  if(branch&&!g.s.branchIds.includes(branch))return fail(403,'branch_forbidden','You cannot report on this branch.');
  if(staff&&!/^[0-9a-f-]{36}$/i.test(staff))return fail(400,'invalid_staff','Invalid stylist filter.');
  if(service&&!/^[0-9a-f-]{36}$/i.test(service))return fail(400,'invalid_service','Invalid service filter.');
  if(!['all','appointments','payments','cash','tips','commissions','discounts','waivers'].includes(type))return fail(400,'invalid_type','Invalid transaction type.');
  if(provider&&!['cash','mpesa','card','bank','other'].includes(provider))return fail(400,'invalid_provider','Invalid payment method.');
  if(status&&!['succeeded','pending','initiating','failed','refunded','cancelled'].includes(status))return fail(400,'invalid_status','Invalid payment status.');
  const format=url.searchParams.get('format')??'csv';
  if(!['csv','print'].includes(format))return fail(400,'invalid_format','Choose CSV or print format.');
  const branches=branch?[branch]:g.s.branchIds;
  const [from]=dayRange(parsed.data.from);
  const [,to]=dayRange(parsed.data.to);
  const db=admin();
  let scopedAppointmentIds:string[]|null=null;
  if(staff||service){
    let q=db.from('appointments').select('id',{count:'exact'}).eq('salon_id',g.s.salonId).in('branch_id',branches);
    if(staff)q=q.eq('staff_id',staff);
    if(service)q=q.eq('service_id',service);
    const {data,error,count}=await q.limit(MAX_ROWS);
    if(error)return fail(500,'report_failed','Could not apply stylist/service filters.');
    if((count??0)>MAX_ROWS)return fail(413,'report_too_large','The stylist/service filter matches more than 10,000 appointments. Narrow the date range.');
    scopedAppointmentIds=(data??[]).map((x:any)=>x.id);
  }
  const should=(name:string)=>type==='all'||type===name;
  const queries:any[]=[];
  if(should('appointments')){
    let q=db.from('appointments').select('id,branch_id,staff_id,service_id,starts_at,status,price,gross_price,discount_amount,payment_status,deposit_waived_at,deposit_waiver_reason,deposit_waiver_policy').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('starts_at',from).lt('starts_at',to);
    if(staff)q=q.eq('staff_id',staff);if(service)q=q.eq('service_id',service);
    queries.push(q.order('starts_at').limit(MAX_ROWS).then((x:any)=>({key:'appointments',...x})));
  }
  if(should('payments')&&(!scopedAppointmentIds||scopedAppointmentIds.length)){
    let q=db.from('salon_payments').select('id,branch_id,appointment_id,provider,payment_kind,amount,currency,status,created_at,completed_at,refunded_at,receipt_number,refund_reference').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('created_at',from).lt('created_at',to);
    if(provider)q=q.eq('provider',provider);if(status)q=q.eq('status',status);if(scopedAppointmentIds)q=q.in('appointment_id',scopedAppointmentIds);
    queries.push(q.order('created_at').limit(MAX_ROWS).then((x:any)=>({key:'payments',...x})));
  }
  if(should('cash')&&!staff&&!service){
    let q=db.from('cash_drawer_entries').select('id,branch_id,entry_type,direction,amount,reference,category,note,created_at').eq('salon_id',g.s.salonId).in('branch_id',branches).neq('entry_type','payment').gte('created_at',from).lt('created_at',to);
    queries.push(q.order('created_at').limit(MAX_ROWS).then((x:any)=>({key:'cash',...x})));
    let reconciliation=db.from('cash_day_reconciliations').select('id,branch_id,business_date,opening_float,collections,expenses,refunds,expected_closing,counted_closing,variance,note').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('business_date',parsed.data.from).lte('business_date',parsed.data.to);
    queries.push(reconciliation.order('business_date').limit(MAX_ROWS).then((x:any)=>({key:'cash_reconciliations',...x})));
  }
  if(should('tips')){
    let q=db.from('appointment_tips').select('id,branch_id,appointment_id,staff_id,amount,method,status,created_at').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('created_at',from).lt('created_at',to);
    if(staff)q=q.eq('staff_id',staff);if(scopedAppointmentIds)q=q.in('appointment_id',scopedAppointmentIds);
    queries.push(q.order('created_at').limit(MAX_ROWS).then((x:any)=>({key:'tips',...x})));
  }
  if(should('commissions')){
    let q=db.from('staff_commission_ledger').select('id,branch_id,appointment_id,staff_id,service_id,basis_amount,gross_basis_amount,discount_amount,commission_amount,status,created_at,rule_snapshot').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('created_at',from).lt('created_at',to);
    if(staff)q=q.eq('staff_id',staff);if(service)q=q.eq('service_id',service);
    queries.push(q.order('created_at').limit(MAX_ROWS).then((x:any)=>({key:'commissions',...x})));
  }
  if(should('waivers')){
    let q=db.from('appointments').select('id,branch_id,staff_id,service_id,deposit_waived_amount,deposit_waiver_reason,deposit_waiver_policy,deposit_waived_at').eq('salon_id',g.s.salonId).in('branch_id',branches).not('deposit_waived_at','is',null).gte('deposit_waived_at',from).lt('deposit_waived_at',to);
    if(staff)q=q.eq('staff_id',staff);if(service)q=q.eq('service_id',service);
    queries.push(q.order('deposit_waived_at').limit(MAX_ROWS).then((x:any)=>({key:'waivers',...x})));
  }
  if(should('discounts')){
    let q=db.from('appointment_discounts').select('id,branch_id,appointment_id,actor_id,gross_price,discount_amount,net_price,reason,created_at').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('created_at',from).lt('created_at',to);
    if(scopedAppointmentIds)q=q.in('appointment_id',scopedAppointmentIds);
    queries.push(q.order('created_at').limit(MAX_ROWS).then((x:any)=>({key:'discounts',...x})));
  }
  if(should('commissions')){
    let q=db.from('staff_commission_adjustments').select('id,branch_id,commission_ledger_id,staff_id,adjustment_amount,adjustment_type,status,reason,created_at,staff_commission_ledger!inner(service_id)').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('created_at',from).lt('created_at',to);
    if(staff)q=q.eq('staff_id',staff);if(service)q=q.eq('staff_commission_ledger.service_id',service);
    queries.push(q.order('created_at').limit(MAX_ROWS).then((x:any)=>({key:'commission_adjustments',...x})));
  }
  if(should('commissions')){
    let payouts=db.from('staff_commission_payouts').select('id,branch_id,staff_id,appointment_id,service_id,amount,direction,method,reference,paid_by,paid_at').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('paid_at',from).lt('paid_at',to);
    if(staff)payouts=payouts.eq('staff_id',staff);if(service)payouts=payouts.eq('service_id',service);
    queries.push(payouts.order('paid_at').limit(MAX_ROWS).then((x:any)=>({key:'commission_payouts',...x})));
  }
  const results=await Promise.all(queries);
  for(const result of results)if(result.error)return fail(500,'report_failed',`Could not load the ${result.key} ledger.`);
  const datasets=new Map(results.map((r:any)=>[r.key,r.data??[]]));
  const appointmentRows=(datasets.get('appointments')??[]) as any[];
  if(appointmentRows.length){
    const ids=appointmentRows.map(a=>a.id);
    const {data:paidRows,error:paidError}=await db.from('salon_payments').select('appointment_id,amount')
      .eq('salon_id',g.s.salonId).in('appointment_id',ids).eq('status','succeeded').limit(MAX_ROWS);
    if(paidError)return fail(500,'report_failed','Could not reconcile outstanding appointment balances.');
    const paidByAppointment=new Map<string,number>();
    for(const p of paidRows??[])paidByAppointment.set(p.appointment_id,(paidByAppointment.get(p.appointment_id)??0)+p.amount);
    for(const a of appointmentRows){
      const due=calculateOutstandingBalance(a.status,Number(a.price),paidByAppointment.get(a.id)??0);
      if(due>0)datasets.set('outstanding_balances',[...(datasets.get('outstanding_balances')??[]),{appointment_id:a.id,branch_id:a.branch_id,staff_id:a.staff_id,starts_at:a.starts_at,amount:due,status:a.payment_status}]);
    }
  }
  for(const [key,value] of datasets)if((value as any[]).length>=MAX_ROWS)return fail(413,'report_too_large',`The ${key} ledger reached the export row limit. Narrow the date range.`);
  const rows:Row[]=[];
  const push=(r:Row)=>rows.push(r);
  for(const a of (datasets.get('appointments')??[]) as any[])push({date:a.starts_at,type:'appointment',reference:a.id,branch:a.branch_id,appointment:a.id,staff:a.staff_id??'',gross:a.gross_price??a.price,discount:a.discount_amount??0,net:a.price,collections:0,cashIn:0,cashOut:0,refundAmount:0,status:a.status,detail:`payment=${a.payment_status}; deposit_waiver=${a.deposit_waived_at?'yes':'no'}; policy=${a.deposit_waiver_policy??''}; reason=${a.deposit_waiver_reason??''}`});
  for(const p of (datasets.get('payments')??[]) as any[]){const amounts=classifyPaymentAmounts(p.status,p.provider,Number(p.amount));push({date:p.created_at,type:'payment',reference:p.receipt_number??p.id,branch:p.branch_id,appointment:p.appointment_id,staff:'',gross:p.amount,discount:0,net:p.amount,collections:amounts.collection,cashIn:amounts.cashIn,cashOut:0,refundAmount:amounts.refund,status:p.status,detail:`${p.provider} kind=${p.payment_kind??'unspecified'} ${p.currency} refund=${p.refund_reference??''}`});}
  for(const x of (datasets.get('outstanding_balances')??[]) as any[])push({date:x.starts_at,type:'outstanding_balance',reference:x.appointment_id,branch:x.branch_id,appointment:x.appointment_id,staff:x.staff_id??'',gross:x.amount,discount:0,net:x.amount,collections:0,cashIn:0,cashOut:0,refundAmount:0,status:x.status,detail:'Outstanding balance at report generation'});
  for(const x of (datasets.get('cash')??[]) as any[])push({date:x.created_at,type:`cash_${x.entry_type}`,reference:x.reference??x.id,branch:x.branch_id,appointment:'',staff:'',gross:0,discount:0,net:x.amount,collections:0,cashIn:x.direction==='in'?x.amount:0,cashOut:x.direction==='out'?x.amount:0,refundAmount:0,status:'recorded',detail:`${x.category??''} ${x.note??''}`});
  for(const x of (datasets.get('cash_reconciliations')??[]) as any[])push({date:x.business_date+'T12:00:00Z',type:'cash_day_reconciliation',reference:x.id,branch:x.branch_id,appointment:'',staff:'',gross:x.collections,discount:0,net:x.expected_closing,collections:0,cashIn:0,cashOut:0,refundAmount:0,status:x.variance===0?'balanced':'variance',detail:`opening=${x.opening_float}; expenses=${x.expenses}; refunds=${x.refunds}; counted=${x.counted_closing}; variance=${x.variance}; ${x.note??''}`});
  for(const x of (datasets.get('tips')??[]) as any[])push({date:x.created_at,type:'tip',reference:x.id,branch:x.branch_id,appointment:x.appointment_id,staff:x.staff_id,gross:x.amount,discount:0,net:x.amount,collections:0,cashIn:0,cashOut:0,refundAmount:0,status:x.status,detail:x.method});
  for(const x of (datasets.get('commissions')??[]) as any[])push({date:x.created_at,type:'commission',reference:x.id,branch:x.branch_id,appointment:x.appointment_id,staff:x.staff_id,gross:x.gross_basis_amount??x.basis_amount,discount:x.discount_amount??0,net:x.commission_amount,collections:0,cashIn:0,cashOut:0,refundAmount:0,status:x.status,detail:JSON.stringify(x.rule_snapshot??{})});
  for(const x of (datasets.get('commission_adjustments')??[]) as any[])push({date:x.created_at,type:`commission_${x.adjustment_type}`,reference:x.id,branch:x.branch_id,appointment:'',staff:x.staff_id,gross:0,discount:0,net:x.adjustment_amount,collections:0,cashIn:0,cashOut:0,refundAmount:0,status:x.status,detail:x.reason});
  for(const x of (datasets.get('commission_payouts')??[]) as any[])push({date:x.paid_at,type:x.direction==='recovery'?'commission_recovery':'commission_payout',reference:x.reference,branch:x.branch_id,appointment:x.appointment_id??'',staff:x.staff_id,gross:x.amount,discount:0,net:x.amount,collections:0,cashIn:0,cashOut:0,refundAmount:0,status:'paid',detail:`method=${x.method}; payout_id=${x.id}; paid_by=${x.paid_by}`});
  for(const x of (datasets.get('discounts')??[]) as any[])push({date:x.created_at,type:'discount',reference:x.id,branch:x.branch_id,appointment:x.appointment_id,staff:'',gross:x.gross_price,discount:x.discount_amount,net:x.net_price,collections:0,cashIn:0,cashOut:0,refundAmount:0,status:'applied',detail:x.reason});
  for(const x of (datasets.get('waivers')??[]) as any[])push({date:x.deposit_waived_at,type:'deposit_waiver',reference:x.id,branch:x.branch_id,appointment:x.id,staff:x.staff_id??'',gross:x.deposit_waived_amount??0,discount:0,net:0,collections:0,cashIn:0,cashOut:0,refundAmount:0,status:'waived',detail:`policy=${x.deposit_waiver_policy??''}; reason=${x.deposit_waiver_reason??''}; ${x.deposit_waived_amount===null?'historical amount not snapshotted':''}`});
  rows.sort((a,b)=>a.date.localeCompare(b.date));
  const columns=['date','transaction_type','reference','branch_id','appointment_id','staff_id','gross_kes','discount_kes','net_kes','collections_kes','cash_drawer_in_kes','cash_drawer_out_kes','refunds_kes','status','detail'];
  const csv=toCsv(columns,rows.map(x=>[new Date(x.date).toLocaleString('sv-SE',{timeZone:'Africa/Nairobi'}),x.type,x.reference,x.branch,x.appointment,x.staff,x.gross,x.discount,x.net,x.collections,x.cashIn,x.cashOut,x.refundAmount,x.status,x.detail]));
  const summary={from:parsed.data.from,to:parsed.data.to,branch:branch||'all_authorized',staff:staff||'all',service:service||'all',provider:provider||'all',status:status||'all',type,rows:rows.length,
    bookedGross:rows.filter(x=>x.type==='appointment').reduce((n,x)=>n+x.gross,0),
    discounts:rows.filter(x=>x.type==='discount').reduce((n,x)=>n+x.discount,0),
    depositWaivers:rows.filter(x=>x.type==='deposit_waiver').length,depositWaivedAmount:rows.filter(x=>x.type==='deposit_waiver').reduce((n,x)=>n+x.gross,0),
    commissionPayouts:rows.filter(x=>x.type==='commission_payout').reduce((n,x)=>n+x.net,0),commissionRecoveries:rows.filter(x=>x.type==='commission_recovery').reduce((n,x)=>n+x.net,0),
    successfulPayments:rows.reduce((n,x)=>n+x.collections,0),refunds:rows.reduce((n,x)=>n+x.refundAmount,0),
    outstanding:rows.filter(x=>x.type==='outstanding_balance').reduce((n,x)=>n+x.net,0),
    cashDrawerIn:rows.reduce((n,x)=>n+x.cashIn,0),cashDrawerOut:rows.reduce((n,x)=>n+x.cashOut,0)};
  const {error:auditError}=await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'report.financial.export',entity:'financial_ledger',meta:summary});
  if(auditError){console.error('[financial-report] audit failed:',auditError.message);return fail(500,'audit_failed','The report could not be exported because its audit record failed.');}
  if(format==='print'){
    const esc=(v:unknown)=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    const bodyRows=rows.map(x=>'<tr>'+[new Date(x.date).toLocaleString('en-KE',{timeZone:'Africa/Nairobi'}),x.type,x.reference,x.gross,x.discount,x.net,x.collections,x.cashIn,x.cashOut,x.refundAmount,x.status,x.detail].map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('');
    const html='<!doctype html><html><head><meta charset="utf-8"><title>Financial ledger '+esc(parsed.data.from)+' to '+esc(parsed.data.to)+'</title><style>body{font:12px Arial,sans-serif;margin:24px;color:#17212b}h1{font-size:22px}p{color:#475467}.metrics{display:flex;gap:18px;flex-wrap:wrap;margin:20px 0}.metrics span{padding:10px;border:1px solid #ddd}table{border-collapse:collapse;width:100%;font-size:10px}th,td{border:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}th{background:#f2f2f2}.actions{display:flex;gap:10px;margin:16px 0}@media print{body{margin:10mm}.actions{display:none}tr{break-inside:avoid}}</style></head><body><h1>Custom financial ledger</h1><p>Period: '+esc(summary.from)+' to '+esc(summary.to)+' · Branch: '+esc(summary.branch)+' · Generated: '+esc(new Date().toLocaleString('en-KE',{timeZone:'Africa/Nairobi'}))+'</p><div class="metrics"><span>Booked gross: KES '+esc(summary.bookedGross)+'</span><span>Discounts: KES '+esc(summary.discounts)+'</span><span>Collections: KES '+esc(summary.successfulPayments)+'</span><span>Refunds: KES '+esc(summary.refunds)+'</span><span>Outstanding: KES '+esc(summary.outstanding)+'</span><span>Cash drawer in: KES '+esc(summary.cashDrawerIn)+'</span><span>Cash drawer out: KES '+esc(summary.cashDrawerOut)+'</span></div><div class="actions"><button id="print">Print / Save PDF</button><button id="png">Download summary PNG</button></div><table><thead><tr>'+['Date','Type','Reference','Gross','Discount','Net','Collections','Drawer in','Drawer out','Refunds','Status','Details'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+bodyRows+'</tbody></table><script>document.getElementById("print").addEventListener("click",()=>window.print());document.getElementById("png").addEventListener("click",()=>{const c=document.createElement("canvas");c.width=1400;c.height=600;const x=c.getContext("2d");if(!x)return;x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.fillStyle="#17212b";x.font="bold 40px Arial";x.fillText("Custom financial ledger",60,75);x.font="22px Arial";x.fillText("'+esc(summary.from)+' to '+esc(summary.to)+' · '+esc(summary.branch)+'",60,120);const m=[["Booked gross",'+summary.bookedGross+'],["Discounts",'+summary.discounts+'],["Collections",'+summary.successfulPayments+'],["Refunds",'+summary.refunds+'],["Outstanding",'+summary.outstanding+'],["Cash drawer in",'+summary.cashDrawerIn+'],["Cash drawer out",'+summary.cashDrawerOut+']];let y=190;for(const [k,v] of m){x.fillStyle="#f2f2f2";x.fillRect(60,y-32,1280,48);x.fillStyle="#344054";x.font="22px Arial";x.fillText(k,85,y);x.textAlign="right";x.fillText("KES "+v.toLocaleString("en-KE"),1310,y);x.textAlign="left";y+=52;}const a=document.createElement("a");a.download="financial-summary.png";a.href=c.toDataURL("image/png");a.click();});</script></body></html>';
    return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Disposition':`inline; filename="financial-ledger-${parsed.data.from}_${parsed.data.to}.html"`}});
  }
  return new Response(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="financial-ledger-${parsed.data.from}_${parsed.data.to}.csv"`,'Cache-Control':'no-store'}});
}
