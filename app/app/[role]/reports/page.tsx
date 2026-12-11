import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { nairobiToday } from '@/lib/salon/dates';
import { change, derive, type Metrics } from '@/lib/salon/metrics';
import { dayRange, monthStart } from '@/lib/salon/staff';
import { kes } from '@/lib/salon/format';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { ReportExportActions } from '@/components/report-export-actions';
import { FinancialReportFilters } from '@/components/financial-report-filters';
import { fetchAllPages } from '@/lib/salon/pagination';

export const dynamic = 'force-dynamic';

type PaymentRow = {
  amount: number;
  status: string;
  provider: string;
  created_at: string;
};
type RefundRow = {
  amount: number;
  refunded_at: string | null;
};
type PendingPaymentRow = { amount: number };

const sum = (rows: { amount: number }[]) => rows.reduce((total, row) => total + row.amount, 0);
const localDay = (value: string) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date(value));

export default async function Reports({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const s = await requireRole(['customer','manager', 'admin']);
  const sp = await searchParams;
  if (s.role === 'customer') {
    const db=admin();
    const [appointmentResult,paymentResult,tipResult,loyaltyResult,redemptionResult,reviewResult] = await Promise.all([
      fetchAllPages((from,to)=>db.from('appointments').select('id,starts_at,status,price,payment_status,salon_services!appointments_service_id_fkey(name),staff_profiles!appointments_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name))').eq('salon_id',s.salonId).eq('customer_id',s.userId).order('starts_at',{ascending:false}).order('id',{ascending:false}).range(from,to)),
      fetchAllPages((from,to)=>db.from('salon_payments').select('id,amount,status,created_at,completed_at,refunded_at,provider').eq('salon_id',s.salonId).eq('customer_id',s.userId).order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to)),
      fetchAllPages((from,to)=>db.from('appointment_tips').select('id,amount,status,method,created_at').eq('salon_id',s.salonId).eq('customer_id',s.userId).order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to)),
      fetchAllPages((from,to)=>db.from('customer_loyalty_transactions').select('id,points,source,description,created_at').eq('salon_id',s.salonId).eq('customer_id',s.userId).order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to)),
      fetchAllPages((from,to)=>db.from('customer_reward_redemptions').select('id,points_debited,status,redemption_code,created_at,salon_reward_catalog(title)').eq('salon_id',s.salonId).eq('customer_id',s.userId).order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to)),
      fetchAllPages((from,to)=>db.from('appointment_reviews').select('id,rating,status,comment,created_at,salon_services!appointment_reviews_service_id_fkey(name),staff_profiles!appointment_reviews_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name))').eq('salon_id',s.salonId).eq('customer_id',s.userId).order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to))
    ]);
    const appointments=appointmentResult.data??[];
    const payments=paymentResult.data??[];
    const tips=tipResult.data??[];
    const loyaltyRows=loyaltyResult.data??[];
    const redemptions=redemptionResult.data??[];
    const reviews=reviewResult.data??[];
    const reportResults=[appointmentResult,paymentResult,tipResult,loyaltyResult,redemptionResult,reviewResult];
    const reportError=reportResults.some(result=>result.error||result.truncated);
    const appts=appointments;
    const paid=(payments??[]).filter((x:any)=>['succeeded','refunded'].includes(x.status)).reduce((n:number,x:any)=>n+x.amount,0);
    const refunds=(payments??[]).filter((x:any)=>x.status==='refunded').reduce((n:number,x:any)=>n+x.amount,0);
    const net=paid-refunds;
    const confirmed=appts.filter((x:any)=>x.status==='completed').length;
    const cancelled=appts.filter((x:any)=>x.status==='cancelled').length;
    const serviceCounts=new Map<string,number>();
    for(const a of appts){const svc=Array.isArray(a.salon_services)?a.salon_services[0]:a.salon_services;const name=svc?.name??'Other';serviceCounts.set(name,(serviceCounts.get(name)??0)+1);}
    const tipTotal=(tips??[]).filter((x:any)=>x.status!=='reversed').reduce((n:number,x:any)=>n+x.amount,0);
    const pointsEarned=(loyaltyRows??[]).filter((x:any)=>x.points>0).reduce((n:number,x:any)=>n+x.points,0);
    const pointsSpent=(loyaltyRows??[]).filter((x:any)=>x.points<0).reduce((n:number,x:any)=>n+Math.abs(x.points),0);
    return <>
      <PageHeader title="My salon history" description="Your own appointments, payment history and recorded tips."/>
      <ReportExportActions title="My salon activity report" metrics={[
        {label:'Appointments',value:reportError?'Unavailable':String(appts.length)},{label:'Completed visits',value:reportError?'Unavailable':String(confirmed)},
        {label:'Cancelled bookings',value:reportError?'Unavailable':String(cancelled)},{label:'Net payments',value:reportError?'Unavailable':kes(net)},
        {label:'Tips reported',value:reportError?'Unavailable':kes(tipTotal)},{label:'Points earned',value:reportError?'Unavailable':String(pointsEarned)},{label:'Points redeemed',value:reportError?'Unavailable':String(pointsSpent)}
      ]} rows={reportError?[]:appts.slice(0,30).map((a:any)=>({label:((Array.isArray(a.salon_services)?a.salon_services[0]:a.salon_services)?.name??'Appointment')+' · '+new Date(a.starts_at).toLocaleDateString('en-KE'),value:a.status}))}/>
      {reportError?<p role="alert" className="card mt-5 text-sm text-danger">Some report data could not be loaded completely. Refresh or narrow the report before relying on totals.</p>:null}
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total appointments" value={reportError?'Unavailable':appts.length}/>
        <StatCard label="Completed visits" value={reportError?'Unavailable':confirmed}/>
        <StatCard label="Net payments" value={reportError?'Unavailable':kes(net)} hint="Successful payments less recorded refunds"/>
        <StatCard label="Tips reported" value={reportError?'Unavailable':kes(tipTotal)} hint="Cash tips may remain pending reconciliation"/>
        <StatCard label="Loyalty points earned" value={reportError?'Unavailable':pointsEarned}/>
        <StatCard label="Loyalty points redeemed" value={reportError?'Unavailable':pointsSpent}/>
      </div>
      <section className="mt-8"><h2 className="label mb-3">Services you have booked</h2>{reportError?<p className="card text-sm text-muted">Service history is incomplete because one or more report queries failed.</p>:!serviceCounts.size?<p className="card text-sm text-muted">No service history yet.</p>:<div className="card">{[...serviceCounts.entries()].sort((a,b)=>b[1]-a[1]).map(([name,count])=><div key={name} className="flex justify-between border-b border-line py-2 text-sm last:border-0"><span>{name}</span><strong>{count}</strong></div>)}</div>}</section>
      <section className="mt-8"><h2 className="label mb-3">Appointment history</h2>{reportError?<p className="card text-sm text-muted">Appointment history is incomplete because one or more report queries failed.</p>:!appts.length?<p className="card text-sm text-muted">Your bookings will appear here.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Date</th><th>Service</th><th>Stylist</th><th>Amount</th><th>Status</th></tr></thead><tbody>{appts.map((a:any)=><tr key={a.id} className="border-b border-line last:border-0"><td className="py-2">{new Date(a.starts_at).toLocaleDateString('en-KE')}</td><td>{(Array.isArray(a.salon_services)?a.salon_services[0]:a.salon_services)?.name??'Appointment'}</td><td>{(Array.isArray(a.staff_profiles)?a.staff_profiles[0]:a.staff_profiles)?.profiles?.full_name??'—'}</td><td>{kes(a.price)}</td><td>{a.status.replaceAll('_',' ')}</td></tr>)}</tbody></table></div>}</section>
      <section className="mt-8"><h2 className="label mb-3">Tip history</h2>{reportError?<p className="card text-sm text-muted">Tip history is incomplete because one or more report queries failed.</p>:!tips?.length?<p className="card text-sm text-muted">No tips recorded.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Date</th><th>Method</th><th>Amount</th><th>Status</th></tr></thead><tbody>{tips.map((x:any,i:number)=><tr key={i} className="border-b border-line last:border-0"><td className="py-2">{new Date(x.created_at).toLocaleDateString('en-KE')}</td><td>{x.method}</td><td>{kes(x.amount)}</td><td>{x.status}</td></tr>)}</tbody></table></div>}</section>
      <section className="mt-8"><h2 className="label mb-3">Rewards and loyalty activity</h2>{reportError?<p className="card text-sm text-muted">Loyalty history is incomplete because one or more report queries failed.</p>:!loyaltyRows?.length?<p className="card text-sm text-muted">No loyalty transactions recorded.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Date</th><th>Activity</th><th>Points</th></tr></thead><tbody>{loyaltyRows.map((x:any,i:number)=><tr key={i} className="border-b border-line last:border-0"><td className="py-2">{new Date(x.created_at).toLocaleDateString('en-KE')}</td><td>{x.description}</td><td>{x.points>0?'+'+x.points:x.points}</td></tr>)}</tbody></table></div>}</section>
      <section className="mt-8"><h2 className="label mb-3">Reward redemption history</h2>{reportError?<p className="card text-sm text-muted">Redemption history is incomplete because one or more report queries failed.</p>:!redemptions?.length?<p className="card text-sm text-muted">No reward redemptions.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Reward</th><th>Points</th><th>Code</th><th>Status</th></tr></thead><tbody>{redemptions.map((x:any,i:number)=><tr key={i} className="border-b border-line last:border-0"><td className="py-2">{x.salon_reward_catalog?.title??'Reward'}</td><td>{x.points_debited}</td><td>{x.redemption_code}</td><td>{x.status}</td></tr>)}</tbody></table></div>}</section>
      <section className="mt-8"><h2 className="label mb-3">Your verified reviews</h2>{reportError?<p className="card text-sm text-muted">Review history is incomplete because one or more report queries failed.</p>:!reviews?.length?<p className="card text-sm text-muted">No reviews submitted.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Service</th><th>Stylist</th><th>Rating</th><th>Status</th></tr></thead><tbody>{reviews.map((x:any,i:number)=><tr key={i} className="border-b border-line last:border-0"><td className="py-2">{(Array.isArray(x.salon_services)?x.salon_services[0]:x.salon_services)?.name??'Service'}</td><td>{(Array.isArray(x.staff_profiles)?x.staff_profiles[0]:x.staff_profiles)?.profiles?.full_name??'Stylist'}</td><td>{x.rating} / 5</td><td>{x.status}</td></tr>)}</tbody></table></div>}</section>
      <section className="mt-8"><h2 className="label mb-3">Payment history</h2>{reportError?<p className="card text-sm text-muted">Payment history is incomplete because one or more report queries failed.</p>:!payments?.length?<p className="card text-sm text-muted">No payment records yet.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Date</th><th>Provider</th><th>Amount</th><th>Status</th></tr></thead><tbody>{payments.map((x:any,i:number)=><tr key={i} className="border-b border-line last:border-0"><td className="py-2">{new Date(x.created_at).toLocaleDateString('en-KE')}</td><td>{x.provider}</td><td>{kes(x.amount)}</td><td>{x.status}</td></tr>)}</tbody></table></div>}</section>
    </>;
  }
  const branchId = sp.branch !== undefined ? (sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : '') : (s.role === 'manager' ? s.branchId : '');
  const today = nairobiToday();
  const start = monthStart(today);
  const end = dayRange(today)[1];
  const db = admin();
  const branchFilter = branchId ? [branchId] : s.branchIds;
  const [{ data: raw }, paymentsResult, refundsResult, pendingResult, {data:branches,error:branchError}] = await Promise.all([
    branchId ? db.rpc('dashboard_metrics_for_branch', { p_actor: s.userId, p_salon: s.salonId, p_branch: branchId }) : db.rpc('dashboard_metrics_for_salon', { p_actor: s.userId, p_salon: s.salonId }),
    fetchAllPages((from,to)=>db.from('salon_payments').select('id,amount,status,provider,created_at')
      .eq('salon_id',s.salonId).in('branch_id',branchFilter).gte('created_at',start).lt('created_at',end)
      .order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to)),
    fetchAllPages((from,to)=>db.from('salon_payments').select('id,amount,provider,refunded_at')
      .eq('salon_id',s.salonId).in('branch_id',branchFilter).eq('status','refunded')
      .gte('refunded_at',start).lt('refunded_at',end).order('refunded_at',{ascending:false}).order('id',{ascending:false}).range(from,to)),
    fetchAllPages((from,to)=>db.from('salon_payments').select('id,amount,created_at')
      .eq('salon_id',s.salonId).in('branch_id',branchFilter).in('status',['pending','initiating'])
      .order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to)),
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('active',true).in('id',s.branchIds).order('name')
  ]);
  const m = raw as Metrics | null;
  const d = m ? derive(m) : null;
  const rev = m ? change(m.month.revenue, m.prev_month.revenue) : null;
  const payments = (paymentsResult.data ?? []) as PaymentRow[];
  const refunds = (refundsResult.data ?? []) as RefundRow[];
  const pendingPayments = (pendingResult.data ?? []) as PendingPaymentRow[];
  const paymentReportError = Boolean(paymentsResult.error || refundsResult.error || pendingResult.error || branchError);
  const paymentReportTruncated = paymentsResult.truncated || refundsResult.truncated || pendingResult.truncated;
  const paymentDataReliable = !paymentReportError && !paymentReportTruncated;
  const [{data:staffOptions},{data:serviceOptions}] = await Promise.all([
    db.from('staff_profiles').select('user_id,profiles!staff_profiles_user_id_fkey(full_name)').eq('salon_id',s.salonId).eq('active',true).in('branch_id',branchFilter).order('user_id'),
    db.from('salon_services').select('id,name,branch_id').eq('salon_id',s.salonId).eq('active',true).is('deleted_at',null).order('name')
  ]);
  const gross = sum(payments.filter((p) => p.status === 'succeeded' || p.status === 'refunded'));
  const refunded = sum(refunds);
  const net = gross - refunded;
  const pending = sum(pendingPayments);

  const daily = new Map<string, { gross: number; refunds: number; count: number }>();
  for (const payment of payments) {
    if (payment.status !== 'succeeded' && payment.status !== 'refunded') continue;
    const day = localDay(payment.created_at);
    const entry = daily.get(day) ?? { gross: 0, refunds: 0, count: 0 };
    entry.gross += payment.amount;
    entry.count += 1;
    daily.set(day, entry);
  }
  for (const refund of refunds) {
    if (!refund.refunded_at) continue;
    const day = localDay(refund.refunded_at);
    const entry = daily.get(day) ?? { gross: 0, refunds: 0, count: 0 };
    entry.refunds += refund.amount;
    daily.set(day, entry);
  }
  const dailyRows = [...daily.entries()].sort(([a], [b]) => b.localeCompare(a));
  const [appointmentResult,reviewResult,followupResult,tipResult,commissionResult,overtimeResult] = await Promise.all([
    fetchAllPages((from,to)=>db.from('appointments').select('id,staff_id,service_id,status,price,customer_id,profiles!appointments_customer_id_fkey(full_name),starts_at,service_started_at,service_ended_at,cancellation_source,cancellation_reason,deposit_waived_at,salon_services!appointments_service_id_fkey(name),staff_profiles!appointments_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name))').eq('salon_id',s.salonId).in('branch_id',branchFilter).gte('starts_at',start).lt('starts_at',end).order('starts_at',{ascending:false}).order('id',{ascending:false}).range(from,to)),
    fetchAllPages((from,to)=>db.from('appointment_reviews').select('id,staff_id,rating,appointments!inner(branch_id)').eq('salon_id',s.salonId).eq('status','published').gte('created_at',start).lt('created_at',end).in('appointments.branch_id',branchFilter).order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to)),
    fetchAllPages((from,to)=>db.from('appointment_followups').select('id,status,followup_type').eq('salon_id',s.salonId).in('branch_id',branchFilter).gte('created_at',start).lt('created_at',end).order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to)),
    fetchAllPages((from,to)=>db.from('appointment_tips').select('id,staff_id,amount,status,method,staff_profiles!appointment_tips_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name))').eq('salon_id',s.salonId).in('branch_id',branchFilter).gte('created_at',start).lt('created_at',end).order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to)),
    fetchAllPages((from,to)=>db.from('staff_commission_ledger').select('id,staff_id,commission_amount,status,staff_profiles!staff_commission_ledger_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name))').eq('salon_id',s.salonId).in('branch_id',branchFilter).gte('created_at',start).lt('created_at',end).order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to)),
    fetchAllPages((from,to)=>db.from('staff_overtime_requests').select('id,staff_id,requested_minutes,actual_minutes,status,staff_profiles!staff_overtime_requests_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name))').eq('salon_id',s.salonId).in('branch_id',branchFilter).gte('created_at',start).lt('created_at',end).order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to))
  ]);
  const reportAppointments=appointmentResult.data??[];
  const reviewRows=reviewResult.data??[];
  const followupRows=followupResult.data??[];
  const tipRows=tipResult.data??[];
  const commissionRows=commissionResult.data??[];
  const overtimeRows=overtimeResult.data??[];
  const operationalResults=[appointmentResult,reviewResult,followupResult,tipResult,commissionResult,overtimeResult];
  const reportAppointmentsError=operationalResults.some(result=>result.error||result.truncated);
  const staffGroups=new Map<string,any>();
  const serviceGroups=new Map<string,any>();
  const cancellationGroups=new Map<string,number>();
  for(const a of reportAppointments??[]){
    const staffKey=a.staff_id??'unassigned';
    const staff=staffGroups.get(staffKey)??{id:staffKey,name:(a.staff_profiles as any)?.profiles?.full_name??'Unassigned',bookings:0,completed:0,cancelled:0,noShows:0,revenue:0,durations:[],ratings:[]};
    staff.bookings++;if(a.status==='completed'){staff.completed++;staff.revenue+=a.price;if(a.service_started_at&&a.service_ended_at)staff.durations.push((new Date(a.service_ended_at).getTime()-new Date(a.service_started_at).getTime())/60000);}
    if(a.status==='cancelled')staff.cancelled++;if(a.status==='no_show')staff.noShows++;
    staffGroups.set(staffKey,staff);
    const serviceKey=a.service_id??'unknown';
    const service=serviceGroups.get(serviceKey)??{id:serviceKey,name:((Array.isArray(a.salon_services)?a.salon_services[0]:a.salon_services) as any)?.name??'Unknown service',bookings:0,completed:0,cancelled:0,revenue:0,durations:[]};
    service.bookings++;if(a.status==='completed'){service.completed++;service.revenue+=a.price;if(a.service_started_at&&a.service_ended_at)service.durations.push((new Date(a.service_ended_at).getTime()-new Date(a.service_started_at).getTime())/60000);}
    if(a.status==='cancelled')service.cancelled++;
    serviceGroups.set(serviceKey,service);
    if(a.status==='cancelled'){const source=a.cancellation_source??'unspecified';cancellationGroups.set(source,(cancellationGroups.get(source)??0)+1);}
  }
  for(const r of reviewRows??[]){const group=staffGroups.get(r.staff_id);if(group)group.ratings.push(r.rating);}
  const staffReport=[...staffGroups.values()].sort((a,b)=>b.revenue-a.revenue);
  const serviceReport=[...serviceGroups.values()].sort((a,b)=>b.bookings-a.bookings);
  const waivers=(reportAppointments??[]).filter((a:any)=>a.deposit_waived_at).length;

  return (
    <>
      <PageHeader title="Reports" description={branchId ? 'All report KPIs and payment activity are filtered to the selected branch.' : 'Report KPIs and payment activity cover your authorised branches.'} />
      <ReportExportActions title={(branchId ? 'Branch management report' : 'Salon management report')+' · '+start+' to '+today}
        metrics={[
          {label:'Completed service value',value:m?kes(m.month.revenue):'Unavailable'},
          {label:'Completed appointments',value:m?String(m.month.completed):'Unavailable'},
          {label:'Average ticket',value:d?kes(d.avgTicket):'Unavailable'},
          {label:'No-show rate',value:d?String(d.noShowRate)+'%':'Unavailable'},
          {label:'Net payment collections',value:paymentDataReliable?kes(net):'Unavailable'}
        ]}
        rows={paymentDataReliable?dailyRows.slice(0,20).map(([day,values])=>({label:day,value:'Gross '+kes(values.gross)+' · Refunds '+kes(values.refunds)+' · Net '+kes(values.gross-values.refunds)})):[]} />
      {(branches ?? []).length > 1 && <form method="get" className="card mb-5 flex flex-wrap items-end gap-2"><label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}><option value="">{s.role === 'admin' ? 'All branches' : 'All assigned branches'}</option>{(branches ?? []).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><button className="btn-ghost">Apply branch</button></form>}
      <FinancialReportFilters
        branches={(branches??[]).map((b:any)=>({id:b.id,name:b.name}))}
        stylists={(staffOptions??[]).map((x:any)=>({id:x.user_id,name:x.profiles?.full_name??'Stylist'}))}
        services={(serviceOptions??[]).filter((x:any)=>!x.branch_id||!branchId||x.branch_id===branchId).map((x:any)=>({id:x.id,name:x.name}))}
        selectedBranch={branchId}
        defaultFrom={start}
        defaultTo={today}
      />
      {m && d && rev && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Appointment revenue" value={kes(m.month.revenue)} trend={rev} hint="vs last month" />
          <StatCard label="Completed" value={m.month.completed} hint={`${m.prev_month.completed} last month`} />
          <StatCard label="Average ticket" value={kes(d.avgTicket)} />
          <StatCard label="No-show rate" value={`${d.noShowRate}%`} hint={`${m.month.no_shows} this month`} />
        </div>
      )}

      <section className="mt-10">
        <h2 className="label mb-3">Branch → stylist → service performance</h2>
        {reportAppointmentsError?<p className="card text-sm text-danger">Operational detail could not be loaded.</p>:<div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Appointments in scope" value={reportAppointments?.length??0}/>
            <StatCard label="Deposit waivers" value={waivers} hint="Waivers are not counted as paid deposits"/>
            <StatCard label="Open follow-ups" value={(followupRows??[]).filter((x:any)=>!['resolved','closed'].includes(x.status)).length}/>
            <StatCard label="Cancellation source records" value={[...cancellationGroups.values()].reduce((a,b)=>a+b,0)}/>
          </div>
          <div className="card overflow-x-auto"><h3 className="label">Stylist breakdown</h3><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Stylist</th><th>Bookings</th><th>Completed</th><th>Cancelled</th><th>Revenue</th><th>Avg actual min</th><th>Rating</th></tr></thead><tbody>{staffReport.map((x:any)=><tr key={x.id} className="border-b border-line last:border-0"><td className="py-2">{x.name}</td><td>{x.bookings}</td><td>{x.completed}</td><td>{x.cancelled}</td><td>{kes(x.revenue)}</td><td>{x.durations.length?Math.round(x.durations.reduce((a:number,b:number)=>a+b,0)/x.durations.length):'—'} {x.durations.length?'min':''}</td><td>{x.ratings.length>=3?(x.ratings.reduce((a:number,b:number)=>a+b,0)/x.ratings.length).toFixed(2)+' / 5':'Low sample'} <span className="text-xs text-muted">n={x.ratings.length}</span></td></tr>)}</tbody></table></div>
          <div className="card overflow-x-auto"><h3 className="label">Service breakdown</h3><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Service</th><th>Bookings</th><th>Completed</th><th>Cancelled</th><th>Revenue</th><th>Avg actual min</th></tr></thead><tbody>{serviceReport.map((x:any)=><tr key={x.id} className="border-b border-line last:border-0"><td className="py-2">{x.name}</td><td>{x.bookings}</td><td>{x.completed}</td><td>{x.cancelled}</td><td>{kes(x.revenue)}</td><td>{x.durations.length?Math.round(x.durations.reduce((a:number,b:number)=>a+b,0)/x.durations.length)+' min':'—'}</td></tr>)}</tbody></table></div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card overflow-x-auto"><h3 className="label">Tips by stylist</h3>{!tipRows?.length?<p className="mt-2 text-sm text-muted">No tips recorded in this period.</p>:<table className="mt-2 w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Stylist</th><th>Amount</th><th>Method</th><th>Status</th></tr></thead><tbody>{tipRows.map((x:any,i:number)=><tr key={i} className="border-b border-line last:border-0"><td className="py-2">{x.staff_profiles?.profiles?.full_name??'Stylist'}</td><td>{kes(x.amount)}</td><td>{x.method}</td><td>{x.status}</td></tr>)}</tbody></table>}</div>
            <div className="card overflow-x-auto"><h3 className="label">Commission accrual and payout</h3>{!commissionRows?.length?<p className="mt-2 text-sm text-muted">No commission ledger entries in this period.</p>:<table className="mt-2 w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Stylist</th><th>Commission</th><th>Status</th></tr></thead><tbody>{commissionRows.map((x:any,i:number)=><tr key={i} className="border-b border-line last:border-0"><td className="py-2">{x.staff_profiles?.profiles?.full_name??'Stylist'}</td><td>{kes(x.commission_amount)}</td><td>{x.status}</td></tr>)}</tbody></table>}</div>
          </div>
          <div className="card overflow-x-auto"><h3 className="label">Overtime control</h3>{!overtimeRows?.length?<p className="mt-2 text-sm text-muted">No overtime requests in this period.</p>:<table className="mt-2 w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Staff</th><th>Requested</th><th>Actual</th><th>Status</th></tr></thead><tbody>{overtimeRows.map((x:any,i:number)=><tr key={i} className="border-b border-line last:border-0"><td className="py-2">{x.staff_profiles?.profiles?.full_name??'Staff'}</td><td>{x.requested_minutes} min</td><td>{x.actual_minutes===null?'Pending clock-out':x.actual_minutes+' min'}</td><td>{x.status.replaceAll('_',' ')}</td></tr>)}</tbody></table>}</div>
          <div className="card overflow-x-auto"><h3 className="label">Appointment and customer drill-down</h3><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Date</th><th>Customer</th><th>Service</th><th>Stylist</th><th>Value</th><th>Status</th><th>Cancellation</th></tr></thead><tbody>{(reportAppointments??[]).slice(0,250).map((a:any)=>{const service=Array.isArray(a.salon_services)?a.salon_services[0]:a.salon_services;const staff=Array.isArray(a.staff_profiles)?a.staff_profiles[0]:a.staff_profiles;return <tr key={a.id} className="border-b border-line last:border-0"><td className="py-2">{new Date(a.starts_at).toLocaleDateString('en-KE')}</td><td>{a.profiles?.full_name??'Customer'}</td><td>{service?.name??'Service'}</td><td>{staff?.profiles?.full_name??'Unassigned'}</td><td>{kes(a.price)}</td><td>{a.status.replaceAll('_',' ')}</td><td>{a.status==='cancelled'?(a.cancellation_source??'unspecified'):'—'}</td></tr>;})}</tbody></table>{(reportAppointments?.length??0)>250&&<p className="mt-2 text-xs text-muted">Showing the latest 250 appointments in this report period. Use the appointment export for the full filtered dataset.</p>}</div>
          <div className="card"><h3 className="label">Cancellation accountability</h3>{!cancellationGroups.size?<p className="text-sm text-muted">No cancellations in this period.</p>:<ul className="space-y-2 text-sm">{[...cancellationGroups.entries()].map(([source,count])=><li key={source} className="flex justify-between"><span>{source.replaceAll('_',' ')}</span><strong>{count}</strong></li>)}</ul>}</div>
        </div>}
      </section>

      <h2 className="label mt-10">Download appointments</h2>
      <form method="get" action="/api/v1/reports/appointments" className="card grid max-w-xl gap-3 sm:grid-cols-3">
        {branchId && <input type="hidden" name="branch" value={branchId} />}
        <div><label className="label" htmlFor="appointments-from">From</label><input id="appointments-from" type="date" name="from" className="field" defaultValue={`${today.slice(0, 7)}-01`} required /></div>
        <div><label className="label" htmlFor="appointments-to">To</label><input id="appointments-to" type="date" name="to" className="field" defaultValue={today} required /></div>
        <div className="flex items-end"><button className="btn w-full">Download CSV</button></div>
        <p className="help sm:col-span-3">Up to 366 days. Opens in Excel or Google Sheets.</p>
      </form>

      <h2 className="label mt-10">Payments this month</h2>
      {paymentReportError ? (
        <p role="alert" className="card text-sm text-danger">Payment reporting could not be loaded. Refresh or contact an administrator before relying on these totals.</p>
      ) : paymentReportTruncated ? (
        <p role="alert" className="card text-sm text-danger">Payment activity exceeds the 10,000-row reporting limit. Narrow the branch or date filters before relying on these totals.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Gross receipts" value={kes(gross)} hint="Successful and subsequently refunded payments" />
            <StatCard label="Refunds recorded" value={kes(refunded)} />
            <StatCard label="Net collected" value={kes(net)} />
            <StatCard label="Pending payments" value={kes(pending)} hint="All outstanding STK attempts" />
          </div>
          <form method="get" action="/api/v1/reports/payments" className="card mt-4 grid max-w-xl gap-3 sm:grid-cols-3">
            {branchId && <input type="hidden" name="branch" value={branchId} />}
            <div><label className="label" htmlFor="payments-from">From</label><input id="payments-from" type="date" name="from" className="field" defaultValue={`${today.slice(0, 7)}-01`} required /></div>
            <div><label className="label" htmlFor="payments-to">To</label><input id="payments-to" type="date" name="to" className="field" defaultValue={today} required /></div>
            <div className="flex items-end"><button className="btn w-full">Download payments CSV</button></div>
            <p className="help sm:col-span-3">Includes payments created or refunded in the selected Nairobi date range. Maximum 366 days and 10,000 unique payment records.</p>
          </form>
          <h3 className="label mt-6">Daily payment activity</h3>
          {dailyRows.length === 0 ? (
            <div className="card text-sm text-muted">No payment activity recorded this month.</div>
          ) : (
            <div className="card overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="border-b border-line text-muted"><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Receipts</th><th className="py-2 pr-3">Refunds</th><th className="py-2">Net</th></tr></thead>
                <tbody>
                  {dailyRows.map(([day, values]) => (
                    <tr key={day} className="border-b border-line last:border-0">
                      <td className="py-2 pr-3">{day}</td>
                      <td className="py-2 pr-3">{kes(values.gross)}</td>
                      <td className="py-2 pr-3">{kes(values.refunds)}</td>
                      <td className="py-2">{kes(values.gross - values.refunds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
