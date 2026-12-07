import { admin } from '@/lib/supabase/admin';
import { fail, guard } from '@/lib/api';
import { rangeQuery } from '@/lib/salon-schemas';
import { dayRange } from '@/lib/salon/staff';
import { toCsv } from '@/lib/salon/csv';

const MAX_ROWS=10000;
type Row={date:string;type:string;reference:string;branch:string;appointment:string;staff:string;gross:number;discount:number;net:number;cashIn:number;cashOut:number;status:string;detail:string};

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
  if(!['all','appointments','payments','cash','tips','commissions','discounts'].includes(type))return fail(400,'invalid_type','Invalid transaction type.');
  if(provider&&!['cash','mpesa','card','bank','other'].includes(provider))return fail(400,'invalid_provider','Invalid payment method.');
  const branches=branch?[branch]:g.s.branchIds;
  const [from,to]=dayRange(parsed.data.from);
  const db=admin();
  let scopedAppointmentIds:string[]|null=null;
  if(staff||service){
    let q=db.from('appointments').select('id').eq('salon_id',g.s.salonId).in('branch_id',branches);
    if(staff)q=q.eq('staff_id',staff);
    if(service)q=q.eq('service_id',service);
    const {data,error}=await q.limit(MAX_ROWS);
    if(error)return fail(500,'report_failed','Could not apply stylist/service filters.');
    scopedAppointmentIds=(data??[]).map((x:any)=>x.id);
  }
  const should=(name:string)=>type==='all'||type===name;
  const queries:any[]=[];
  if(should('appointments')){
    let q=db.from('appointments').select('id,branch_id,staff_id,service_id,starts_at,status,price,gross_price,discount_amount,payment_status').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('starts_at',from).lt('starts_at',to);
    if(staff)q=q.eq('staff_id',staff);if(service)q=q.eq('service_id',service);
    queries.push(q.order('starts_at').limit(MAX_ROWS).then((x:any)=>({key:'appointments',...x})));
  }
  if(should('payments')&&(!scopedAppointmentIds||scopedAppointmentIds.length)){
    let q=db.from('salon_payments').select('id,branch_id,appointment_id,provider,amount,currency,status,created_at,completed_at,refunded_at,receipt_number,refund_reference').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('created_at',from).lt('created_at',to);
    if(provider)q=q.eq('provider',provider);if(status)q=q.eq('status',status);if(scopedAppointmentIds)q=q.in('appointment_id',scopedAppointmentIds);
    queries.push(q.order('created_at').limit(MAX_ROWS).then((x:any)=>({key:'payments',...x})));
  }
  if(should('cash')){
    let q=db.from('cash_drawer_entries').select('id,branch_id,entry_type,direction,amount,reference,note,created_at').eq('salon_id',g.s.salonId).in('branch_id',branches).neq('entry_type','payment').gte('created_at',from).lt('created_at',to);
    queries.push(q.order('created_at').limit(MAX_ROWS).then((x:any)=>({key:'cash',...x})));
  }
  if(should('tips')){
    let q=db.from('appointment_tips').select('id,branch_id,appointment_id,staff_id,amount,method,status,created_at').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('created_at',from).lt('created_at',to);
    if(staff)q=q.eq('staff_id',staff);if(scopedAppointmentIds)q=q.in('appointment_id',scopedAppointmentIds);
    queries.push(q.order('created_at').limit(MAX_ROWS).then((x:any)=>({key:'tips',...x})));
  }
  if(should('commissions')){
    let q=db.from('staff_commission_ledger').select('id,branch_id,appointment_id,staff_id,service_id,basis_amount,commission_amount,status,created_at,rule_snapshot').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('created_at',from).lt('created_at',to);
    if(staff)q=q.eq('staff_id',staff);if(service)q=q.eq('service_id',service);
    queries.push(q.order('created_at').limit(MAX_ROWS).then((x:any)=>({key:'commissions',...x})));
  }
  if(should('discounts')){
    let q=db.from('appointment_discounts').select('id,branch_id,appointment_id,actor_id,gross_price,discount_amount,net_price,reason,created_at').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('created_at',from).lt('created_at',to);
    if(scopedAppointmentIds)q=q.in('appointment_id',scopedAppointmentIds);
    queries.push(q.order('created_at').limit(MAX_ROWS).then((x:any)=>({key:'discounts',...x})));
  }
  if(should('commissions')){
    let q=db.from('staff_commission_adjustments').select('id,branch_id,commission_ledger_id,staff_id,adjustment_amount,adjustment_type,status,reason,created_at').eq('salon_id',g.s.salonId).in('branch_id',branches).gte('created_at',from).lt('created_at',to);
    if(staff)q=q.eq('staff_id',staff);
    queries.push(q.order('created_at').limit(MAX_ROWS).then((x:any)=>({key:'commission_adjustments',...x})));
  }
  const results=await Promise.all(queries);
  for(const result of results)if(result.error)return fail(500,'report_failed',`Could not load the ${result.key} ledger.`);
  const datasets=new Map(results.map((r:any)=>[r.key,r.data??[]]));
  for(const [key,value] of datasets)if((value as any[]).length>=MAX_ROWS)return fail(413,'report_too_large',`The ${key} ledger reached the export row limit. Narrow the date range.`);
  const rows:Row[]=[];
  const push=(r:Row)=>rows.push(r);
  for(const a of (datasets.get('appointments')??[]) as any[])push({date:a.starts_at,type:'appointment',reference:a.id,branch:a.branch_id,appointment:a.id,staff:a.staff_id??'',gross:a.gross_price??a.price,discount:a.discount_amount??0,net:a.price,cashIn:0,cashOut:0,status:a.status,detail:`payment=${a.payment_status}`});
  for(const p of (datasets.get('payments')??[]) as any[])push({date:p.created_at,type:'payment',reference:p.receipt_number??p.id,branch:p.branch_id,appointment:p.appointment_id,staff:'',gross:p.amount,discount:0,net:p.amount,cashIn:['succeeded','refunded'].includes(p.status)?p.amount:0,cashOut:0,status:p.status,detail:`${p.provider} ${p.currency} refund=${p.refund_reference??''}`});
  for(const x of (datasets.get('cash')??[]) as any[])push({date:x.created_at,type:`cash_${x.entry_type}`,reference:x.reference??x.id,branch:x.branch_id,appointment:'',staff:'',gross:0,discount:0,net:x.amount,cashIn:x.direction==='in'?x.amount:0,cashOut:x.direction==='out'?x.amount:0,status:'recorded',detail:x.note??''});
  for(const x of (datasets.get('tips')??[]) as any[])push({date:x.created_at,type:'tip',reference:x.id,branch:x.branch_id,appointment:x.appointment_id,staff:x.staff_id,gross:x.amount,discount:0,net:x.amount,cashIn:0,cashOut:0,status:x.status,detail:x.method});
  for(const x of (datasets.get('commissions')??[]) as any[])push({date:x.created_at,type:'commission',reference:x.id,branch:x.branch_id,appointment:x.appointment_id,staff:x.staff_id,gross:x.basis_amount,discount:0,net:x.commission_amount,cashIn:0,cashOut:x.status==='paid'?x.commission_amount:0,status:x.status,detail:JSON.stringify(x.rule_snapshot??{})});
  for(const x of (datasets.get('commission_adjustments')??[]) as any[])push({date:x.created_at,type:`commission_${x.adjustment_type}`,reference:x.id,branch:x.branch_id,appointment:'',staff:x.staff_id,gross:0,discount:0,net:x.adjustment_amount,cashIn:0,cashOut:x.status==='paid'?Math.max(0,x.adjustment_amount):0,status:x.status,detail:x.reason});
  for(const x of (datasets.get('discounts')??[]) as any[])push({date:x.created_at,type:'discount',reference:x.id,branch:x.branch_id,appointment:x.appointment_id,staff:'',gross:x.gross_price,discount:x.discount_amount,net:x.net_price,cashIn:0,cashOut:0,status:'applied',detail:x.reason});
  rows.sort((a,b)=>a.date.localeCompare(b.date));
  const csv=toCsv(['date','transaction_type','reference','branch_id','appointment_id','staff_id','gross_kes','discount_kes','net_kes','cash_in_kes','cash_out_kes','status','detail'],rows.map(x=>[new Date(x.date).toLocaleString('sv-SE',{timeZone:'Africa/Nairobi'}),x.type,x.reference,x.branch,x.appointment,x.staff,x.gross,x.discount,x.net,x.cashIn,x.cashOut,x.status,x.detail]));
  const summary={from:parsed.data.from,to:parsed.data.to,branch:branch||'all_authorized',staff:staff||'all',service:service||'all',provider:provider||'all',status:status||'all',type,rows:rows.length,
    bookedGross:rows.filter(x=>x.type==='appointment').reduce((n,x)=>n+x.gross,0),
    discounts:rows.filter(x=>x.type==='discount').reduce((n,x)=>n+x.discount,0),
    successfulPayments:rows.filter(x=>x.type==='payment'&&['succeeded','refunded'].includes(x.status)).reduce((n,x)=>n+x.net,0),
    cashMovementsIn:rows.reduce((n,x)=>n+x.cashIn,0),cashMovementsOut:rows.reduce((n,x)=>n+x.cashOut,0)};
  const {error:auditError}=await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'report.financial.export',entity:'financial_ledger',meta:summary});
  if(auditError){console.error('[financial-report] audit failed:',auditError.message);return fail(500,'audit_failed','The report could not be exported because its audit record failed.');}
  return new Response(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="financial-ledger-${parsed.data.from}_${parsed.data.to}.csv"`,'Cache-Control':'no-store'}});
}
