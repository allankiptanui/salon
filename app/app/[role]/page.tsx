import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { can } from '@/lib/permissions';
import { fmtDateTime, nairobiToday } from '@/lib/salon/dates';
import { BarChart } from '@/components/bar-chart';
import { change, derive, type Metrics } from '@/lib/salon/metrics';
import { dayRange, monthStart } from '@/lib/salon/staff';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { EmptyState } from '@/components/ui/empty-state';
import { QueryErrorState } from '@/components/ui/query-error-state';
import { StatusBadge } from '@/components/ui/status-badge';
import { kes } from '@/lib/salon/format';
import { RefreshAppointments } from '@/components/refresh-appointments';
import { FavoriteStylistButton } from '@/components/favorite-stylist-button';
import { LoyaltySummary } from '@/components/loyalty-summary';
import { fetchAllPages } from '@/lib/salon/pagination';
import { summarizeCashOperations } from '@/lib/salon/dashboard-operations';
import { AttendanceDashboardAction } from '@/components/attendance-dashboard-action';
import { RequestsDashboardAction } from '@/components/requests-dashboard-action';
import { getRoleRequestCount } from '@/lib/salon/request-inbox-count';

const greeting = () => { const h = (new Date().getUTCHours() + 3) % 24; return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export const dynamic = 'force-dynamic';

export default async function RoleHome({ searchParams }: { searchParams?: Promise<{ branch?: string }> }) {
  const s = await requireRole(['customer', 'staff', 'receptionist', 'manager', 'admin']);
  const sp = searchParams ? await searchParams : {};
  const branchId = sp.branch !== undefined ? (sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : '') : (s.role === 'manager' ? s.branchId : '');
  const db = admin();
  const roleRequestCount = await getRoleRequestCount(db, s);

  if (s.role === 'receptionist') {
    return <>
      <PageHeader title={`Welcome${s.fullName ? `, ${s.fullName.split(' ')[0]}` : ''}`} description="Reception workspace · manage branch bookings and cash collections." />
      <RequestsDashboardAction role={s.role} count={roleRequestCount} />
      <AttendanceDashboardAction role="receptionist" />
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <Link href="/app/receptionist/bookings" className="card block hover:border-brand/40"><p className="font-semibold">Bookings and cash deposits</p><p className="mt-1 text-sm text-muted">Find customer appointments, collect deposits and settle cash balances.</p></Link>
        <Link href="/app/receptionist/calendar" className="card block hover:border-brand/40"><p className="font-semibold">Appointment calendar</p><p className="mt-1 text-sm text-muted">View today's and upcoming appointments across your assigned branches.</p></Link>
        <Link href="/app/receptionist/customers" className="card block hover:border-brand/40"><p className="font-semibold">Customer lookup</p><p className="mt-1 text-sm text-muted">Find customers by name or phone with reception-level contact details.</p></Link>
        <Link href="/app/receptionist/walk-ins" className="card block hover:border-brand/40"><p className="font-semibold">New walk-in booking</p><p className="mt-1 text-sm text-muted">Assist a customer who is already at reception.</p></Link>
        <Link href="/app/receptionist/queue" className="card block hover:border-brand/40"><p className="font-semibold">Live QR queue</p><p className="mt-1 text-sm text-muted">See new arrivals, call customers and offer appointment times.</p></Link>
        <Link href="/app/receptionist/cash" className="card block hover:border-brand/40"><p className="font-semibold">Branch cash management</p><p className="mt-1 text-sm text-muted">Open the till, record expenses, close shifts and print reconciliation summaries.</p></Link>
      </div>
    </>;
  }

  if (s.role === 'customer') {
    const nowIso = new Date().toISOString();
    const { data: next, error: nextError } = await db.from('appointments')
      .select('id,starts_at,ends_at,status,price,salon_services!appointments_service_id_fkey(name,duration_min),staff_profiles!appointments_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name))')
      .eq('salon_id', s.salonId).eq('customer_id', s.userId).in('status', ['pending', 'confirmed']).gte('starts_at', nowIso)
      .order('starts_at').limit(1);
    if (nextError) console.error('[customer-dashboard] next appointment query failed:', nextError.message);
    const [{data:favourites,error:favouriteError},{data:feed,error:feedError},{data:stylists,error:stylistError},{data:reviews,error:reviewsError}] = await Promise.all([
      db.from('customer_favorite_stylists').select('staff_id').eq('salon_id',s.salonId).eq('customer_id',s.userId),
      db.from('customer_feed_items').select('id,title,body,category,starts_at,ends_at').eq('salon_id',s.salonId).eq('active',true).lte('starts_at',nowIso).or(`ends_at.is.null,ends_at.gt.${nowIso}`).or(`branch_id.is.null,branch_id.eq.${s.branchId}`).order('starts_at',{ascending:false}).limit(5),
      db.from('staff_profiles').select('user_id,bio,profiles!staff_profiles_user_id_fkey(full_name)').eq('salon_id',s.salonId).eq('active',true).or(`branch_id.is.null,branch_id.eq.${s.branchId}`).limit(8),
      db.from('appointment_reviews').select('staff_id,rating').eq('salon_id',s.salonId).eq('status','published').gte('created_at',new Date(Date.now()-180*86400000).toISOString()).limit(2000)
    ]);
    if(favouriteError||feedError||stylistError||reviewsError) console.error('[customer-dashboard] engagement data failed:',favouriteError?.message,feedError?.message,stylistError?.message,reviewsError?.message);
    const favouriteIds=new Set((favourites??[]).map((x:any)=>x.staff_id));
    const favouriteStaff=(stylists??[]).filter((x:any)=>favouriteIds.has(x.user_id));
    const suggestedStaff=(stylists??[]).filter((x:any)=>!favouriteIds.has(x.user_id)).slice(0,4);
    const ratingStats=new Map<string,{sum:number;count:number}>();
    for(const r of reviews??[]){const v=ratingStats.get(r.staff_id)??{sum:0,count:0};v.sum+=r.rating;v.count++;ratingStats.set(r.staff_id,v);}
    const recommendedStaff=(stylists??[]).map((x:any)=>({...x,rating:ratingStats.get(x.user_id)})).filter((x:any)=>x.rating?.count>=3).sort((a:any,b:any)=>(b.rating.sum/b.rating.count)-(a.rating.sum/a.rating.count)).slice(0,3);
    const nextErrorMessage = nextError ? (process.env.NODE_ENV === 'development' ? nextError.message : 'Your next appointment could not be loaded. Please refresh and try again.') : '';
    const a: any = next?.[0];
    return (
      <>
        <PageHeader title={`${greeting()}${s.fullName ? `, ${s.fullName.split(' ')[0]}` : ''}`} description="Your appointments and bookings in one place."
          actions={<div className="flex items-center gap-2"><RefreshAppointments /><Link href="/app/customer/calendar-settings" className="btn-ghost">Calendar sync</Link><Link href="/app/customer/book" className="btn">Book an appointment</Link></div>} />
        <RequestsDashboardAction role={s.role} count={roleRequestCount} />
        {nextErrorMessage && <p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{nextErrorMessage}</p>}
        <h2 className="label">Your next appointment</h2>
        {nextErrorMessage ? null : a ? (
          <div className="card flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-display text-2xl font-semibold">{a.salon_services?.name}</p>
              <p className="mt-1 text-xs text-muted">Booking reference: #{a.id.slice(0, 8).toUpperCase()}</p>
              <p className="mt-1 text-sm text-muted">{fmtDateTime(a.starts_at)} · with {a.staff_profiles?.profiles?.full_name ?? 'your stylist'}</p><p className="text-xs text-muted">Expected finish: {fmtDateTime(a.ends_at)} · {a.salon_services?.duration_min ?? '—'} minute service</p>
              <div className="mt-2"><StatusBadge status={a.status} /></div>
            </div>
            <Link href="/app/customer/appointments" className="btn-ghost">Manage</Link>
          </div>
        ) : <EmptyState title="Nothing booked yet" text="Pick a service, a stylist and a time. It takes about a minute." action={<Link href="/app/customer/book" className="btn">Book now</Link>} />}
        <details className="mt-6 rounded-2xl border border-line bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold">Explore stylists, rewards and salon updates</summary>
          <div className="mt-4 space-y-6">
        <section>
          <div className="mb-3 flex items-center justify-between"><h2 className="label">Your favourite stylists</h2><Link href="/app/customer/book" className="btn-ghost btn-sm">Book a visit</Link></div>
          {favouriteStaff.length ? <div className="grid gap-3 sm:grid-cols-2">{favouriteStaff.map((st:any)=><div key={st.user_id} className="card flex items-center justify-between gap-3"><div><p className="font-medium">{st.profiles?.full_name??'Stylist'}</p><p className="text-xs text-muted">{st.bio??'Your saved stylist'}</p></div><FavoriteStylistButton staffId={st.user_id} initial /></div>)}</div> : <p className="card text-sm text-muted">Save a stylist after browsing the team so you can find them quickly next time.</p>}
        </section>
        <section className="mt-8">
          <h2 className="label mb-3">Discover stylists</h2>
          {suggestedStaff.length ? <div className="grid gap-3 sm:grid-cols-2">{suggestedStaff.map((st:any)=><div key={st.user_id} className="card flex items-center justify-between gap-3"><div><p className="font-medium">{st.profiles?.full_name??'Stylist'}</p><p className="text-xs text-muted">{st.bio??'Available stylist'}</p></div><FavoriteStylistButton staffId={st.user_id} initial={false} /></div>)}</div> : <p className="text-sm text-muted">No additional stylists to show right now.</p>}
        </section>
        <div className="rounded-xl border border-line bg-card p-4"><LoyaltySummary /></div>
        <section className="mt-8">
          <h2 className="label mb-3">Recommended by verified reviews</h2>
          {!recommendedStaff.length?<p className="card text-sm text-muted">We need at least three published verified reviews before highlighting a stylist by rating. You can still browse and favourite any active stylist.</p>:<div className="grid gap-3 sm:grid-cols-2">{recommendedStaff.map((st:any)=><div key={st.user_id} className="card flex items-center justify-between gap-3"><div><p className="font-medium">{st.profiles?.full_name??'Stylist'}</p><p className="text-xs text-muted">★ {(st.rating.sum/st.rating.count).toFixed(2)} / 5 · {st.rating.count} verified reviews</p></div><FavoriteStylistButton staffId={st.user_id} initial={favouriteIds.has(st.user_id)}/></div>)}</div>}
        </section>
        <section className="mt-8">
          <h2 className="label mb-3">Updates and recommendations</h2>
          {!feed?.length ? <p className="card text-sm text-muted">There are no new salon updates right now. Check back for care tips, offers and announcements.</p> : <div className="grid gap-3 sm:grid-cols-2">{feed.map((item:any)=><article key={item.id} className="card"><p className="text-xs uppercase tracking-wide text-muted">{item.category}</p><h3 className="mt-1 font-semibold">{item.title}</h3><p className="mt-2 text-sm text-muted">{item.body}</p></article>)}</div>}
        </section>
          </div>
        </details>
      </>
    );
  }

  if (s.role === 'manager' || s.role === 'admin') {
    const [opsStart, opsEnd] = dayRange(nairobiToday());
    let recentQuery = db.from('appointments').select('id,starts_at,status,branch_id,profiles!customer_id(full_name),salon_services!appointments_service_id_fkey(name),staff_profiles!appointments_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name))')
      .eq('salon_id', s.salonId);
    let operationsQuery = db.from('appointments').select('branch_id,status,payment_status')
      .eq('salon_id', s.salonId).gte('starts_at', opsStart).lt('starts_at', opsEnd);
    let branchesQuery = db.from('salon_branches').select('id,name,code').eq('salon_id',s.salonId).eq('active',true);
    if (s.role === 'manager') {
      recentQuery = branchId ? recentQuery.eq('branch_id',branchId) : recentQuery.in('branch_id', s.branchIds);
      operationsQuery = branchId ? operationsQuery.eq('branch_id',branchId) : operationsQuery.in('branch_id', s.branchIds);
      branchesQuery = branchesQuery.in('id', s.branchIds);
    } else if (s.role === 'admin' && branchId) {
      recentQuery = recentQuery.eq('branch_id',branchId);
      operationsQuery = operationsQuery.eq('branch_id',branchId);
    }
    const [{ data: raw, error }, { data: recent, error: recentError }, { data: branchRows, error: branchError }, { data: operationRows, error: operationError }] = await Promise.all([
      branchId ? db.rpc('dashboard_metrics_for_branch', { p_actor: s.userId, p_salon: s.salonId, p_branch: branchId }) : db.rpc('dashboard_metrics_for_salon', { p_actor: s.userId, p_salon: s.salonId }),
      recentQuery.order('created_at', { ascending: false }).limit(8),
      branchesQuery.order('name'),
      operationsQuery.limit(2000)
    ]);
    if (error || !raw) {
      console.error('[management-dashboard] metrics query failed:', error?.message);
      return <QueryErrorState title="Dashboard unavailable" message="The dashboard metrics could not be loaded. Retry, or contact an administrator if the problem continues." />;
    }
    if (recentError || branchError || operationError) console.error('[management-dashboard] operations query failed:', recentError?.message, branchError?.message, operationError?.message);
    const recentErrorMessage = recentError || branchError || operationError ? (process.env.NODE_ENV === 'development' ? recentError?.message ?? branchError?.message ?? operationError?.message : 'Operations data could not be loaded.') : '';
    const operations = (operationRows ?? []) as { branch_id: string; status: string; payment_status: string }[];
    const visibleBranches = (branchRows ?? []).filter((branch:any)=>!branchId || branch.id===branchId);
    const branchOperations = visibleBranches.map((branch: any) => {
      const rows = operations.filter(row => row.branch_id === branch.id);
      return { ...branch, total: rows.length, pending: rows.filter(row => row.status === 'pending').length,
        confirmed: rows.filter(row => row.status === 'confirmed').length, completed: rows.filter(row => row.status === 'completed').length,
        depositOutstanding: rows.filter(row => row.payment_status === 'unpaid').length };
    });
    let requestsQuery = db.from('manager_requests').select('id',{count:'exact',head:true})
      .eq('salon_id',s.salonId).in('status',['submitted','under_review','awaiting_information','in_progress']);
    if(s.role==='manager') requestsQuery=requestsQuery.eq('submitted_by',s.userId).in('origin_branch_id',s.branchIds);
    else if(branchId) requestsQuery=requestsQuery.eq('origin_branch_id',branchId);
    let approvalsQuery = db.from('admin_approval_requests').select('id',{count:'exact',head:true})
      .eq('salon_id',s.salonId).eq('status','pending');
    if(s.authority!=='owner') approvalsQuery=approvalsQuery.eq('requested_by',s.userId);
    const branchScope = branchId ? [branchId] : s.branchIds;
    const metricToday = nairobiToday();
    const metricMonthStart = monthStart(metricToday);
    const businessMonthStart = `${metricToday.slice(0,7)}-01`;    const cashEntriesPromise = fetchAllPages((from,to)=>db.from('cash_drawer_entries')
      .select('branch_id,entry_type,direction,amount,created_at').eq('salon_id',s.salonId)
      .in('branch_id',branchScope).gte('created_at',metricMonthStart).lt('created_at',opsEnd)
      .order('created_at',{ascending:true}).order('id',{ascending:true}).range(from,to));
    const cashReconciliationsPromise = fetchAllPages((from,to)=>db.from('cash_day_reconciliations')
      .select('branch_id,business_date,collections,expenses,refunds,variance').eq('salon_id',s.salonId)
      .in('branch_id',branchScope).gte('business_date',businessMonthStart).lte('business_date',metricToday)
      .order('business_date',{ascending:true}).order('id',{ascending:true}).range(from,to));
    const replacementQuery = db.from('appointment_replacement_requests').select('id',{count:'exact',head:true})
      .eq('salon_id',s.salonId).in('branch_id',branchScope).eq('manager_status','pending');
    const expenseApprovalQuery = db.from('cash_expense_approval_requests').select('id',{count:'exact',head:true})
      .eq('salon_id',s.salonId).in('branch_id',branchScope).eq('status','pending');
    const drawerOpeningQuery = db.from('cash_drawer_open_requests').select('id',{count:'exact',head:true})
      .eq('salon_id',s.salonId).in('branch_id',branchScope).eq('status','pending');
    const overtimeQuery = db.from('staff_overtime_requests').select('id',{count:'exact',head:true})
      .eq('salon_id',s.salonId).in('status',s.role==='admin'?['pending','needs_admin_approval']:['pending']).in('branch_id',branchScope);
    const timeOffQuery = db.from('staff_time_off_requests').select('id',{count:'exact',head:true})
      .eq('salon_id',s.salonId).eq('status','pending').in('branch_id',branchScope);
    const incidentQuery = db.from('manager_requests').select('id',{count:'exact',head:true})
      .eq('salon_id',s.salonId).eq('request_type','incident_escalation')
      .in('status',['submitted','under_review','awaiting_information','in_progress'])
      .in('origin_branch_id',branchScope);
    const activeShiftQuery = db.from('staff_time_entries').select('id',{count:'exact',head:true})
      .eq('salon_id',s.salonId).in('branch_id',branchScope).is('clock_out_at',null);
    const activeBreakQuery = db.from('staff_time_breaks').select('id',{count:'exact',head:true})
      .eq('salon_id',s.salonId).in('branch_id',branchScope).is('ended_at',null);
    const [
      {count:requestCount,error:requestCountError},
      {count:approvalCount,error:approvalCountError},
      {count:overtimeCount,error:overtimeCountError},
      {count:timeOffCount,error:timeOffCountError},
      {count:incidentCount,error:incidentCountError},
      {count:activeShiftCount,error:activeShiftError},
      {count:activeBreakCount,error:activeBreakError},
      {count:replacementCount,error:replacementError},
      {count:expenseApprovalCount,error:expenseApprovalError},
      {count:drawerOpeningCount,error:drawerOpeningError},
      cashEntriesResult,
      cashReconciliationsResult
    ] = await Promise.all([requestsQuery,approvalsQuery,overtimeQuery,timeOffQuery,incidentQuery,activeShiftQuery,activeBreakQuery,
      replacementQuery,expenseApprovalQuery,drawerOpeningQuery,cashEntriesPromise,cashReconciliationsPromise]);
    if(requestCountError||approvalCountError||overtimeCountError||timeOffCountError||incidentCountError||activeShiftError||activeBreakError||replacementError||expenseApprovalError||drawerOpeningError) {
      console.error('[management-dashboard] governance counts failed:',requestCountError?.message,approvalCountError?.message,overtimeCountError?.message,timeOffCountError?.message,incidentCountError?.message,activeShiftError?.message,activeBreakError?.message,replacementError?.message,expenseApprovalError?.message,drawerOpeningError?.message);
    }
    const cashSummary = cashEntriesResult.error || cashReconciliationsResult.error || cashEntriesResult.truncated || cashReconciliationsResult.truncated
      ? null : summarizeCashOperations(cashEntriesResult.data??[],cashReconciliationsResult.data??[]);
    const m = raw as Metrics;
    const d = derive(m);
    const rev = change(m.month.revenue, m.prev_month.revenue);
    const bookingDrilldown = (filters: Record<string, string>) => {
      const params = new URLSearchParams(filters);
      if (branchId) params.set('branch', branchId);
      return `/app/${s.role}/bookings?${params.toString()}`;
    };
    const kpis: [string, string, string?, string?][] = [
      ['Completed service value', kes(m.month.revenue), `${rev.text} vs last month (${m.prev_month.revenue.toLocaleString()})`, bookingDrilldown({ status: 'completed', from: metricMonthStart, to: metricToday })],
      ['Completed', String(m.month.completed), `${m.prev_month.completed} last month`, bookingDrilldown({ status: 'completed', from: metricMonthStart, to: metricToday })],
      ['Bookings made', String(m.month.bookings), `${m.month.cancelled} cancelled`],
      ['Today', String(m.today), 'active appointments'],
      ['Awaiting confirmation', String(m.pending), 'future, pending', bookingDrilldown({ status: 'pending', upcoming: '1' })],
      ['Avg completed ticket', kes(d.avgTicket), 'Completed service value ÷ completed appointments', bookingDrilldown({ status: 'completed', from: metricMonthStart, to: metricToday })],
      ['No-show rate', `${d.noShowRate}%`, `${m.month.no_shows} this month · no-shows ÷ (completed + no-shows)`, bookingDrilldown({ status: 'completed,no_show', from: metricMonthStart, to: metricToday })],
      ['Customers', String(m.customers.total), `${m.customers.new_month} new this month`],
      ['Active (90 days)', String(m.customers.active_90d), 'Customers with a booking in the last 90 days'],
      ['Retention', `${d.retention}%`, `${m.customers.repeat} repeat customers ÷ ${m.customers.with_completed} customers with completed appointments`]
    ];
    const short = (day: string) => day.slice(8);
    return (
      <>
        <PageHeader title={`${greeting()}${s.fullName ? `, ${s.fullName.split(' ')[0]}` : ''}`} description="Live from your bookings. Month figures use Nairobi time."
          actions={<div className="flex items-center gap-2"><RefreshAppointments /><Link href={`/app/${s.role}/calendar`} className="btn-ghost">Open calendar</Link></div>} />
        <RequestsDashboardAction role={s.role} count={roleRequestCount} />
        {s.role === 'manager' && <AttendanceDashboardAction role="manager" />}
        {(branchRows ?? []).length > 1 && <form method="get" className="mb-5 flex flex-wrap items-end gap-2"><label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}><option value="">{s.role === 'admin' ? 'All branches' : 'All assigned branches'}</option>{(branchRows ?? []).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><button className="btn-ghost">Apply branch</button></form>}
        <p className="mb-2 text-xs text-muted">{branchId ? 'All KPIs, charts and appointment lists below are filtered to the selected branch.' : 'KPIs and charts are consolidated across all authorised branches.'}</p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {kpis.slice(0, 5).map(([label, value, sub, href]) => href ? <Link key={label} href={href} aria-label={`Open records for ${label}`} className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"><StatCard label={label} value={value} hint={sub} /></Link> : <StatCard key={label} label={label} value={value} hint={sub} />)}
        </div>
        <details className="mt-3 rounded-xl border border-line bg-card p-3">
          <summary className="cursor-pointer text-xs font-semibold">More business metrics · customers, average ticket and retention</summary>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-5">
            {kpis.slice(5).map(([label, value, sub, href]) => href ? <Link key={label} href={href} aria-label={`Open records for ${label}`} className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"><StatCard label={label} value={value} hint={sub} /></Link> : <StatCard key={label} label={label} value={value} hint={sub} />)}
          </div>
        </details>
        <section className="mt-8 grid gap-3 md:grid-cols-2">
          <Link href={`/app/${s.role}/requests`} className="card block hover:border-brand/40">
            <p className="font-semibold">{s.role==='admin'?'Manager request inbox':'Your manager requests'}</p>
            <p className="mt-1 text-2xl font-semibold">{requestCount??0}</p>
            <p className="text-xs text-muted">Requests awaiting action or completion</p>
          </Link>
          {s.role === 'admin' && <Link href={`/app/${s.role}/approvals`} className="card block hover:border-brand/40">
            <p className="font-semibold">{s.authority==='owner'?'Owner approval queue':'Your approval requests'}</p>
            <p className="mt-1 text-2xl font-semibold">{approvalCount??0}</p>
            <p className="text-xs text-muted">{s.authority==='owner'?'High-risk actions awaiting your decision':'Requests awaiting owner decision'}</p>
          </Link>}
        </section>
        <details className="mt-6 rounded-2xl border border-line bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold">More operations · exceptions, workflow, cash and branches</summary>
          <div className="mt-4 space-y-6">
        <section className="mt-0">
          <div className="mb-3 flex items-center justify-between gap-3"><h2 className="label">Operational exceptions</h2><Link href={`/app/${s.role}/workforce`} className="btn-ghost btn-sm">Open workforce</Link></div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Link href={`/app/${s.role}/workforce`} className="card block hover:border-brand/40">
              <p className="text-2xl font-semibold">{timeOffCount ?? 0}</p>
              <p className="text-sm font-medium">Time-off requests</p>
              <p className="text-xs text-muted">Awaiting manager review · authorised branches</p>
            </Link>
            <Link href={`/app/${s.role}/workforce`} className="card block hover:border-brand/40">
              <p className="text-2xl font-semibold">{overtimeCount ?? 0}</p>
              <p className="text-sm font-medium">Overtime requests</p>
              <p className="text-xs text-muted">Awaiting review · authorised branches</p>
            </Link>
            <Link href={`/app/${s.role}/performance`} className="card block hover:border-brand/40">
              <p className="text-2xl font-semibold">{branchOperations.reduce((total: number, branch: any) => total + branch.total, 0)}</p>
              <p className="text-sm font-medium">Today's appointments</p>
              <p className="text-xs text-muted">Across the selected branch scope</p>
            </Link>
            <Link href={`/app/${s.role}/requests`} className="card block hover:border-brand/40">
              <p className="text-2xl font-semibold">{incidentCount ?? 0}</p>
              <p className="text-sm font-medium">Open incident escalations</p>
              <p className="text-xs text-muted">Submitted, under review or in progress</p>
            </Link>
            <Link href={`/app/${s.role}/workforce`} className="card block hover:border-brand/40">
              <p className="text-2xl font-semibold">{activeShiftCount ?? 0}</p>
              <p className="text-sm font-medium">Staff clocked in</p>
              <p className="text-xs text-muted">{activeBreakCount ?? 0} currently on a logged break</p>
            </Link>
          </div>
        </section>
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between gap-3"><h2 className="label">Workflow control</h2><span className="text-xs text-muted">Pending items · selected branch scope</span></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Link href={`/app/${s.role}/replacements${branchId?`?branch=${branchId}`:''}`} className="card block hover:border-brand/40">
              <p className="text-2xl font-semibold">{replacementError?'—':replacementCount??0}</p><p className="text-sm font-medium">Appointment replacements</p><p className="text-xs text-muted">Awaiting customer consent or manager decision</p>
            </Link>
            <Link href={`/app/${s.role}/cash${branchId?`?branch=${branchId}`:''}`} className="card block hover:border-brand/40">
              <p className="text-2xl font-semibold">{expenseApprovalError?'—':expenseApprovalCount??0}</p><p className="text-sm font-medium">Cash expenses awaiting approval</p><p className="text-xs text-muted">Above-limit cashier expenses</p>
            </Link>
            <Link href={`/app/${s.role}/cash${branchId?`?branch=${branchId}`:''}`} className="card block hover:border-brand/40">
              <p className="text-2xl font-semibold">{drawerOpeningError?'—':drawerOpeningCount??0}</p><p className="text-sm font-medium">Drawer opening requests</p><p className="text-xs text-muted">Receptionist shifts awaiting manager authorisation</p>
            </Link>
          </div>
        </section>
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between gap-3"><h2 className="label">Cash control · month to date</h2><Link href={`/app/${s.role}/reports${branchId?`?branch=${branchId}`:''}`} className="btn-ghost btn-sm">Open reports</Link></div>
          {cashSummary ? <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard label="Cash collections" value={kes(cashSummary.collections)} hint="Drawer-recorded payment entries" />
            <StatCard label="Cash expenses" value={kes(cashSummary.expenses)} hint="Approved drawer expenses" />
            <StatCard label="Cash refunds" value={kes(cashSummary.refunds)} hint="Recorded drawer refunds" />
            <StatCard label="Reconciled days" value={cashSummary.reconciliationCount} hint="Daily reconciliation records" />
            <StatCard label="Net variance" value={kes(cashSummary.variance)} hint={`${cashSummary.varianceDays} days with a non-zero variance`} />
          </div> : <p role="status" className="card text-sm text-muted">Cash control metrics are unavailable. Confirm the Phase I migration is applied and retry; no totals are estimated.</p>}
          <p className="mt-2 text-xs text-muted">Cash figures are based on recorded drawer entries and reconciliation records, not all electronic payments. They are not interchangeable with completed service value.</p>
        </section>
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between gap-3"><h2 className="label">Branch operations · today</h2><span className="text-xs text-muted">Nairobi time · refresh to update</span></div>
          {!branchOperations.length ? <EmptyState title="No assigned branches" text="Ask the salon owner to assign your branch access." /> : (
            <div className="grid gap-3 md:grid-cols-2">
              {branchOperations.map((branch: any) => <div className="card" key={branch.id}>
                <div className="flex items-center justify-between gap-3"><p className="font-semibold">{branch.name}</p><span className="text-xs text-muted">{branch.code}</span></div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">                  <div><p className="text-lg font-semibold">{branch.total}</p><p className="text-xs text-muted">Appointments</p></div>
                  <div><p className="text-lg font-semibold">{branch.pending}</p><p className="text-xs text-muted">Pending</p></div>
                  <div><p className="text-lg font-semibold">{branch.confirmed}</p><p className="text-xs text-muted">Confirmed</p></div>
                  <div><p className="text-lg font-semibold">{branch.depositOutstanding}</p><p className="text-xs text-muted">Unpaid</p></div>
                </div>
              </div>)}
            </div>
          )}
        </section>
          </div>
        </details>
        <section className="mt-6">
          <div className="mb-3 flex items-center justify-between gap-3"><h2 className="label">Recent appointments</h2><Link href={`/app/${s.role}/bookings`} className="btn-ghost btn-sm">View all bookings</Link></div>
          {recentErrorMessage && <QueryErrorState title="Recent appointments unavailable" message="The recent appointment list could not be loaded. Retry the dashboard or open the appointments page." />}
          {!recentErrorMessage && !recent?.length ? <EmptyState title="No appointments yet" text="Customer bookings will appear here as soon as they are submitted." /> : (
            <ul className="space-y-2">{(recent ?? []).map((a: any) => <li key={a.id} className="card flex flex-wrap items-center justify-between gap-3 !py-3">
              <div><p className="font-medium">{a.salon_services?.name ?? 'Appointment'} · {a.profiles?.full_name ?? 'Customer'}</p>
                <p className="text-xs text-muted">#{a.id.slice(0, 8).toUpperCase()} · {fmtDateTime(a.starts_at)} · {a.staff_profiles?.profiles?.full_name ?? 'Unassigned'}</p></div>
              <StatusBadge status={a.status} />
            </li>)}</ul>
          )}
        </section>
        <details className="mt-6 rounded-2xl border border-line bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold">Performance trends and team summary</summary>
          <div className="mt-4 space-y-5">
        <div className="grid gap-4 md:grid-cols-2">
          <BarChart title="Bookings per day (last 14 days)" data={m.daily.map((x) => ({ label: short(x.day), value: x.bookings }))} />
          <BarChart title="Completed service value per day (KES)" data={m.daily.map((x) => ({ label: short(x.day), value: x.revenue }))} format={(n) => `KES ${n.toLocaleString()}`} />
        </div>
        <p className="mt-4 text-xs text-muted">Metric definitions: completed service value is the recorded appointment value for completed services, not cash collected. Average completed ticket = completed service value ÷ completed appointments. No-show rate = no-shows ÷ (completed + no-shows). Retention = repeat customers ÷ customers with completed appointments. Month metrics use Africa/Nairobi dates.</p>
        <h2 className="label mt-10">Team this month</h2>
        {!m.staff.length ? <EmptyState title="No stylists yet" text="An admin adds stylists from Users, then you set their services and hours in Team." /> : (
          <div className="card overflow-x-auto !p-0">
            <table className="table-clean">
              <thead><tr><th>Stylist</th><th>Completed</th><th>Service value</th><th>No-shows</th></tr></thead>
              <tbody>
                {m.staff.map((x) => (
                  <tr key={x.id}><td>{x.name ?? 'Stylist'}{!x.active && <span className="ml-2 text-xs text-muted">(inactive)</span>}</td>
                    <td>{x.completed}</td><td>{kes(x.revenue)}</td><td>{x.no_shows}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
          </div>
        </details>
      </>
    );
  }

  if (s.role === 'staff') {
    const today = nairobiToday();
    const [d0, d1] = dayRange(today);
    const nowIso = new Date().toISOString();
    const [{ count: todayCount, error: todayError }, { count: toConfirm, error: confirmError }, { data: monthDone, error: monthError }, { data: nextRows, error: nextError }] = await Promise.all([
      db.from('appointments').select('id', { count: 'exact', head: true }).eq('salon_id', s.salonId).eq('branch_id', s.branchId).eq('staff_id', s.userId).in('status', ['pending', 'confirmed']).gte('starts_at', d0).lt('starts_at', d1),
      db.from('appointments').select('id', { count: 'exact', head: true }).eq('salon_id', s.salonId).eq('branch_id', s.branchId).eq('staff_id', s.userId).eq('status', 'pending').gte('starts_at', nowIso),
      db.from('appointments').select('price').eq('salon_id', s.salonId).eq('branch_id', s.branchId).eq('staff_id', s.userId).eq('status', 'completed').gte('starts_at', monthStart(today)).limit(1000),
      db.from('appointments').select('id,starts_at,status,salon_services!appointments_service_id_fkey(name),profiles!customer_id(full_name)')
        .eq('salon_id', s.salonId).eq('branch_id', s.branchId).eq('staff_id', s.userId).in('status', ['pending', 'confirmed']).gte('starts_at', nowIso).order('starts_at').limit(1)
    ]);
    const dashboardError = [todayError, confirmError, monthError, nextError].find(Boolean);
    if (dashboardError) console.error('[staff-dashboard] appointment query failed:', dashboardError.message);
    const dashboardErrorMessage = dashboardError ? (process.env.NODE_ENV === 'development' ? dashboardError.message : 'Your appointment dashboard could not be loaded. Please refresh or contact an administrator.') : '';
    const done = monthDone ?? [];
    const earned = done.reduce((t: number, r: any) => t + r.price, 0);
    const n: any = nextRows?.[0];
    const stats: [string, string | number][] = [
      ['Today', todayCount ?? 0], ['Awaiting confirmation', toConfirm ?? 0],
      ['Completed this month', done.length], ['Service value this month', kes(earned)]
    ];
    return (
      <>
        <PageHeader title={`${greeting()}${s.fullName ? `, ${s.fullName.split(' ')[0]}` : ''}`} description="Your day at a glance." actions={<div className="flex items-center gap-2"><RefreshAppointments /><Link href="/app/staff/bookings" className="btn-ghost">All bookings</Link><Link href="/app/staff/calendar" className="btn-ghost">Open calendar</Link></div>} />
        <RequestsDashboardAction role={s.role} count={roleRequestCount} />
        <AttendanceDashboardAction role="staff" />
        {dashboardErrorMessage && <p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{dashboardErrorMessage}</p>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map(([label, value]) => <StatCard key={label} label={label} value={value} />)}
        </div>
        <h2 className="label mt-10">Next up</h2>
        {dashboardErrorMessage ? null : n ? (
          <div className="card flex flex-wrap items-center justify-between gap-3">
            <div><p className="font-display text-2xl font-semibold">{n.salon_services?.name} · {n.profiles?.full_name ?? 'Customer'}</p><p className="mt-1 text-xs text-muted">Booking reference: #{n.id.slice(0, 8).toUpperCase()}</p><p className="mt-1 text-sm text-muted">{fmtDateTime(n.starts_at)}</p><div className="mt-2"><StatusBadge status={n.status} /></div></div>
            <Link href="/app/staff/schedule" className="btn-ghost">Open schedule</Link>
          </div>
        ) : <EmptyState title="Nothing coming up" text="New bookings appear here as soon as customers make them." />}
      </>
    );
  }

  let q = db.from('appointments').select('id,starts_at,status,price,salon_services!appointments_service_id_fkey(name)').eq('salon_id', s.salonId).order('starts_at', { ascending: false }).limit(20);
  if (!can(s.role, 'appointment:read_all')) q = q.eq('staff_id', s.userId).eq('branch_id', s.branchId);
  const { data } = await q;
  return (
    <>
      <h1 className="text-2xl font-semibold">Welcome{s.fullName ? `, ${s.fullName.split(' ')[0]}` : ''}.</h1>
      <h2 className="label mt-8">Appointments</h2>
      {!data?.length ? <p className="card text-sm text-muted">No appointments yet.</p> : (
        <ul className="space-y-2">
          {data.map((a: any) => (
            <li key={a.id} className="card flex items-center justify-between gap-3">
              <div><p className="font-medium">{a.salon_services?.name}</p><p className="text-sm text-muted">{fmtDateTime(a.starts_at)}</p></div>
              <div className="text-right text-sm"><p>KES {a.price.toLocaleString()}</p><p className="text-muted">{a.status}</p></div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}