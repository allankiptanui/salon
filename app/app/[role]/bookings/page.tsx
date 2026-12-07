import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { StatusActions } from '@/components/status-actions';
import { RecordBalancePayment } from '@/components/record-balance-payment';
import { RecordCashPayment } from '@/components/record-cash-payment';
import { PaymentHistory } from '@/components/payment-history';
import { fmtDateTime } from '@/lib/salon/dates';
import { dayRange } from '@/lib/salon/staff';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/empty-state';
import { kes } from '@/lib/salon/format';
import { RefreshAppointments } from '@/components/refresh-appointments';
import { getSettings } from '@/lib/settings';
import { CustomerReschedule } from '@/components/customer-reschedule';
import { DepositWaiverAction } from '@/components/deposit-waiver-action';
import { ManagerReactivateAppointment } from '@/components/manager-reactivate-appointment';
import { DiscountApplyForm } from '@/components/discount-apply-form';
import { CommissionAttributionForm } from '@/components/commission-attribution-form';
import { appointmentSearchFilter, normalizeBookingSearch, profileSearchFilter } from '@/lib/salon/booking-search';

export const dynamic = 'force-dynamic';
const PAGE = 20;
const STATUSES = ['pending', 'confirmed', 'completed', 'cancelled', 'no_show'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export default async function Bookings({ searchParams, params }: { searchParams: Promise<Record<string, string | undefined>>; params: Promise<{ role: string }> }) {
  const s = await requireRole(['staff', 'receptionist', 'manager', 'admin']);
  const { role } = await params;
  if (role !== s.role) notFound();
  const sp = await searchParams;
  const branchId = sp.branch !== undefined ? (sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : '') : (s.role === 'manager' || s.role === 'receptionist' ? s.branchId : '');
  const status = ['completed,no_show'].includes(sp.status ?? '') ? sp.status! : STATUSES.includes(sp.status ?? '') ? sp.status! : '';
  const statusValues = status ? status.split(',') : [];
  const upcomingOnly = sp.upcoming === '1';
  const staff = UUID.test(sp.staff ?? '') ? sp.staff! : '';
  const service = UUID.test(sp.service ?? '') ? sp.service! : '';
  const search = normalizeBookingSearch(sp.q ?? '');
  const from = DATE.test(sp.from ?? '') ? sp.from! : '';
  const to = DATE.test(sp.to ?? '') ? sp.to! : '';
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const db = admin();
  const { depositPercent } = await getSettings(s.salonId);
  const { data: customerMatches, error: customerSearchError } = search && !UUID.test(search)
    ? await db.from('profiles').select('id').eq('role', 'customer').is('deleted_at', null)
        .or(profileSearchFilter(search)).limit(100)
    : { data: [] as { id: string }[], error: null };
  const matchingCustomerIds = (customerMatches ?? []).map((customer) => customer.id);

  let q = db.from('appointments')
    .select('id,branch_id,service_id,staff_id,starts_at,ends_at,status,price,gross_price,discount_amount,payment_status,deposit_waived_at,deposit_waived_amount,arrived_at,service_started_at,service_ended_at,notes,salon_services!appointments_service_id_fkey(name,duration_min),profiles!customer_id(full_name,phone),staff_profiles!appointments_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name)),salon_branches!appointments_branch_fk(name)', { count: 'exact' }).eq('salon_id', s.salonId);
  if (s.role === 'staff') q = q.eq('staff_id', s.userId).eq('branch_id', s.branchId);
  if (s.role === 'manager' || s.role === 'receptionist') q = branchId ? q.eq('branch_id', branchId) : q.in('branch_id', s.branchIds);
  if (s.role === 'admin' && branchId) q = q.eq('branch_id', branchId);
  if (statusValues.length === 1) q = q.eq('status', statusValues[0]);
  else if (statusValues.length > 1) q = q.in('status', statusValues);
  if (upcomingOnly) q = q.gte('starts_at', new Date().toISOString());
  if (staff) q = q.eq('staff_id', staff);
  if (service) q = q.eq('service_id', service);
  if (search) {
    if (UUID.test(search)) q = q.eq('id', search);
    else q = q.or(appointmentSearchFilter(search, matchingCustomerIds));
  }
  if (from) q = q.gte('starts_at', dayRange(from)[0]);
  if (to) q = q.lt('starts_at', dayRange(to)[1]);
  const [{ data: bookingRows, count, error: bookingError }, { data: stylistRows, error: staffError }, { data: serviceRows, error: serviceError }, { data: branches, error: branchError }] = await Promise.all([
    q.order('starts_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1),
    (s.role === 'staff' ? Promise.resolve({ data: [] as any[], error: null }) : db.from('staff_profiles').select('user_id,profiles!staff_profiles_user_id_fkey(full_name)').eq('salon_id', s.salonId).eq('active',true).in('branch_id', branchId ? [branchId] : s.branchIds)),
    db.from('salon_services').select('id,name,branch_id').eq('salon_id', s.salonId).eq('active',true).is('deleted_at',null).order('name'),
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('active',true).in('id',s.branchIds).order('name')
  ]);
  const {data:discountRules}=s.role==='manager'||s.role==='admin'
    ? await db.from('discount_rules').select('id,name,branch_id,service_id,discount_type,discount_value,max_discount_amount,starts_at,ends_at').eq('salon_id',s.salonId).eq('active',true).lte('starts_at',new Date().toISOString()).or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`).limit(200)
    : {data:[] as any[]};
  const appointmentIds = (bookingRows ?? []).map((row: any) => row.id);
  const [{ data: paymentRows, error: paymentRowsError }, { data: drawerRows, error: drawerRowsError }] = await Promise.all([
    appointmentIds.length ? db.from('salon_payments').select('appointment_id,amount').eq('salon_id',s.salonId).eq('status','succeeded').in('appointment_id',appointmentIds)
      : Promise.resolve({ data: [] as any[], error: null }),
    db.from('cash_drawer_sessions').select('id,branch_id').eq('salon_id',s.salonId).in('branch_id',s.branchIds).is('closed_at',null)
  ]);
  if (paymentRowsError || drawerRowsError) console.error('[bookings] cash balance lookup failed:',paymentRowsError?.message,drawerRowsError?.message);
  const paidByAppointment = new Map<string,number>();
  for (const payment of paymentRows ?? []) paidByAppointment.set(payment.appointment_id,(paidByAppointment.get(payment.appointment_id)??0)+payment.amount);
  const drawerByBranch = new Map((drawerRows ?? []).map((drawer:any)=>[drawer.branch_id,drawer.id]));
  const {data:attributionRows,error:attributionError}=['manager','admin'].includes(s.role)&&appointmentIds.length
    ? await db.from('appointment_service_attributions').select('id,appointment_id,service_id,staff_id,gross_amount').eq('salon_id',s.salonId).in('appointment_id',appointmentIds)
    : {data:[] as any[],error:null};
  if(attributionError)console.error('[bookings] commission attribution lookup failed:',attributionError.message);
  const attributionByAppointment=new Map<string,any[]>();
  for(const item of attributionRows??[])attributionByAppointment.set(item.appointment_id,[...(attributionByAppointment.get(item.appointment_id)??[]),item]);

  const visibleServices = (serviceRows ?? []).filter((x: any) => !x.branch_id || (branchId ? x.branch_id === branchId : s.branchIds.includes(x.branch_id)));
  const { data: eligibleLinks, error: eligibleError } = service
    ? await db.from('staff_services').select('staff_id').eq('salon_id',s.salonId).eq('service_id',service)
    : { data: null, error: null };
  const eligibleIds = eligibleLinks ? new Set(eligibleLinks.map((x: any) => x.staff_id)) : null;
  const stylists = (stylistRows ?? []).filter((x: any) => !eligibleIds || eligibleIds.has(x.user_id));
  const data = bookingRows;
  const queryError = [bookingError, staffError, serviceError, branchError, eligibleError, customerSearchError].find(Boolean);
  if (queryError) console.error('[bookings] query failed:', queryError.message);
  const errorMessage = queryError ? (process.env.NODE_ENV === 'development' ? queryError.message : 'Appointments could not be loaded. Please refresh or contact an administrator.') : '';
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: number) => {
    const u = new URLSearchParams(); if (branchId) u.set('branch', branchId); if (status) u.set('status', status); if (upcomingOnly) u.set('upcoming','1'); if (staff) u.set('staff', staff);
    if (service) u.set('service', service); if (search) u.set('q', search);
    if (from) u.set('from', from); if (to) u.set('to', to); u.set('page', String(p));
    return `/app/${role}/bookings?${u}`;
  };

  return (
    <>
      <PageHeader title="Bookings" description={s.role === "staff" ? "View your assigned bookings and appointment history." : "Search, filter and update every appointment."} actions={<div className="flex items-center gap-2"><RefreshAppointments /><Link href={`/app/${role}/calendar`} className="btn-ghost">Calendar view</Link></div>} />
      {errorMessage && <p role="alert" className="mt-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{errorMessage}</p>}
      <form className="card grid gap-3 sm:grid-cols-6" method="get">
        {s.role !== 'staff' && (branches ?? []).length > 1 && <div><label className="label">Branch</label><select name="branch" className="field" defaultValue={branchId}><option value="">{s.role === 'admin' ? 'All branches' : 'All assigned branches'}</option>{(branches ?? []).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></div>}
        <div><label className="label">Status</label><select name="status" className="field" defaultValue={status}><option value="">All</option>{STATUSES.map((x) => <option key={x} value={x}>{x.replace('_', ' ')}</option>)}<option value="completed,no_show">Completed + no-show</option></select></div>
        {s.role !== 'staff' && <div><label className="label">Stylist</label><select name="staff" className="field" defaultValue={staff}><option value="">All</option>{(stylists ?? []).map((x: any) => <option key={x.user_id} value={x.user_id}>{x.profiles?.full_name ?? 'Stylist'}</option>)}</select></div>}
        <div><label className="label">Service</label><select name="service" className="field" defaultValue={service}><option value="">All services</option>{visibleServices.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <div><label className="label">Customer or booking search</label><input name="q" className="field" maxLength={80} placeholder="Customer name, phone, full booking ID or note" defaultValue={search} /></div>
        <div><label className="label">From</label><input type="date" name="from" className="field" defaultValue={from} /></div>
        <div><label className="label">To</label><input type="date" name="to" className="field" defaultValue={to} /></div>
        <div className="flex items-end gap-2"><button className="btn !min-h-11">Filter</button><Link href={`/app/${role}/bookings`} className="btn-ghost">Clear</Link></div>
      </form>
      <p className="mt-3 text-sm text-muted">{count ?? 0} result{count === 1 ? '' : 's'}</p>

      {errorMessage ? null : !data?.length ? <div className="mt-4"><EmptyState title="No bookings match" text="Try clearing a filter." /></div> : (
        <ul className="mt-4 space-y-3">
          {data.map((a: any) => (
            <li key={a.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{a.salon_services?.name} · {fmtDateTime(a.starts_at)}</p><p className="mt-1 text-xs text-muted">Expected finish: {a.ends_at ? fmtDateTime(a.ends_at) : 'Not recorded'} · Standard duration: {a.salon_services?.duration_min ?? '—'} min</p>
                  <p className="mt-1 text-xs text-muted">Booking reference: #{a.id.slice(0, 8).toUpperCase()} · {a.salon_branches?.name ?? 'Branch'}</p>
                  <p className="mt-1 text-sm">{a.profiles?.full_name ?? 'Customer'}{a.profiles?.phone && <> · +{a.profiles.phone}</>} <span className="text-muted">with {a.staff_profiles?.profiles?.full_name ?? 'Stylist'}</span></p>
                  {a.notes && <p className="mt-1 text-sm text-muted">Note: {a.notes}</p>}
                </div>
                <div className="text-right"><StatusBadge status={a.status} /><p className="mt-1 text-sm">{kes(a.price)}</p></div>
              </div>
              <div className="mt-2 text-xs text-muted">Payment: {a.payment_status === 'paid' ? 'Paid in full' : a.deposit_waived_at ? `Deposit waived · ${a.deposit_waived_amount===null?'historical amount unavailable':kes(a.deposit_waived_amount)} · balance outstanding` : a.payment_status === 'deposit_paid' ? `${depositPercent}% deposit received` : a.payment_status === 'refunded' ? 'Refund recorded' : 'Deposit outstanding'}</div>
              {['receptionist','manager'].includes(s.role) && ['unpaid','deposit_paid'].includes(a.payment_status) && a.status !== 'cancelled' && a.status !== 'no_show' && (() => {
                const paid = paidByAppointment.get(a.id) ?? 0;
                const depositDue = Math.ceil(a.price * depositPercent / 100);
                const amountDue = Math.max(0,(a.payment_status === 'unpaid' ? depositDue : a.price)-paid);
                return amountDue > 0 ? <RecordCashPayment appointmentId={a.id} amountDue={amountDue} paymentStatus={a.payment_status} drawerSessionId={(drawerByBranch.get(a.branch_id) as string | undefined) ?? null} role={role} /> : null;
              })()}
              {['receptionist','manager','admin'].includes(s.role) && a.payment_status === 'deposit_paid' && <RecordBalancePayment appointmentId={a.id} role={s.role as 'receptionist'|'manager'|'admin'} />}
              <PaymentHistory appointmentId={a.id} role={role} cashSessionId={(drawerByBranch.get(a.branch_id) as string | undefined) ?? null} canRefund={['receptionist','admin','manager'].includes(s.role)} refundRole={s.role === 'receptionist' ? 'receptionist' : s.role === 'manager' ? 'manager' : 'admin'} canReconcile={role === 'admin' || role === 'manager'} />
              {(s.role==='manager'||s.role==='admin')&&a.payment_status==='unpaid'&&['pending','confirmed'].includes(a.status)&&<DepositWaiverAction appointmentId={a.id} />}
              {(s.role==='manager'||s.role==='admin')&&a.payment_status==='unpaid'&&a.discount_amount===0&&['pending','confirmed'].includes(a.status)&&<DiscountApplyForm appointmentId={a.id} rules={(discountRules??[]).filter((r:any)=>(!r.branch_id||r.branch_id===a.branch_id)&&(!r.service_id||r.service_id===a.service_id))} grossPrice={a.gross_price??a.price}/>}
              {(s.role==='manager'||s.role==='admin')&&['pending','confirmed','arrived','waiting','in_service'].includes(a.status)&&<><CommissionAttributionForm appointmentId={a.id} services={visibleServices.map((x:any)=>({id:x.id,name:x.name}))} stylists={stylists.map((x:any)=>({id:x.user_id,name:x.profiles?.full_name??'Stylist'}))} defaultService={a.service_id} defaultStaff={a.staff_id} defaultAmount={a.gross_price??a.price}/>{(attributionByAppointment.get(a.id)??[]).length>0&&<p className="mt-1 text-xs text-muted">Recorded service splits: {(attributionByAppointment.get(a.id)??[]).map((x:any)=>`${visibleServices.find((v:any)=>v.id===x.service_id)?.name??'Service'} · ${kes(x.gross_amount)}`).join(' | ')}</p>}</>}


              {s.role !== 'receptionist' && <div className="mt-3"><StatusActions id={a.id} status={a.status} startsAt={a.starts_at} paymentStatus={a.payment_status} /></div>}
              {(s.role==='manager'||s.role==='admin')&&['pending','confirmed'].includes(a.status)&&<CustomerReschedule appointmentId={a.id} manager />}
              {(s.role==='manager'||s.role==='admin')&&a.status==='cancelled'&&<ManagerReactivateAppointment appointmentId={a.id} />}
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} pages={pages} href={link} />
    </>
  );
}
