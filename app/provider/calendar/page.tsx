import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Independent provider calendar' };
export const dynamic = 'force-dynamic';

type Search = { account?: string; week?: string };
type ScheduleDay = {
  local_date: string;
  total: number;
  pending: number;
  confirmed: number;
  in_service: number;
  completed: number;
  cancelled: number;
  no_show: number;
  completed_value_by_currency: { currency_code: string; amount_minor: number }[];
};
type Booking = {
  id: string;
  service_name_snapshot: string;
  starts_at: string;
  ends_at: string;
  status: string;
  delivery_mode: string;
  location_label_snapshot: string | null;
  customer: { full_name: string | null } | null;
};
type AvailabilityRule = { weekday: number; start_time: string; end_time: string };
type AvailabilityException = { exception_date: string; exception_type: string; start_time: string | null; end_time: string | null; reason: string | null };
type TimeOff = { id: string; starts_at: string; ends_at: string; reason: string | null; status: string };

function accountRecord(row: any) {
  const account = Array.isArray(row.provider_accounts) ? row.provider_accounts[0] : row.provider_accounts;
  if (!account || account.provider_type !== 'independent' || account.status !== 'active') return null;
  return { id: row.provider_account_id as string, name: account.account_name as string | null, role: row.role as string };
}

function validDate(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value;
}
function addDays(value: string, amount: number) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}
function mondayOf(value: string) {
  const day = new Date(`${value}T00:00:00.000Z`).getUTCDay();
  return addDays(value, -((day + 6) % 7));
}
function localMidnightUtc(value: string, timezone: string) {
  const [year, month, day] = value.split('-').map(Number);
  const target = Date.UTC(year, month - 1, day, 0, 0, 0);
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
  let instant = target;
  for (let i = 0; i < 5; i++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part => [part.type, part.value]));
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
    const delta = target - represented;
    instant += delta;
    if (delta === 0) break;
  }
  const check = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part => [part.type, part.value]));
  if (Number(check.year) !== year || Number(check.month) !== month || Number(check.day) !== day || Number(check.hour) !== 0) {
    throw new Error('Could not resolve the calendar week in the professional timezone.');
  }
  return new Date(instant).toISOString();
}
function localDate(value: string, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  const fields = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}
function time(value: string, timezone: string) {
  return new Intl.DateTimeFormat('en-KE', { timeZone: timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}
function dayLabel(value: string, timezone: string) {
  return new Intl.DateTimeFormat('en-KE', { timeZone: timezone, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(localMidnightUtc(value, timezone)));
}
function weekHref(account: string, week: string) {
  return `/provider/calendar?account=${encodeURIComponent(account)}&week=${encodeURIComponent(week)}`;
}

export default async function ProviderCalendarPage({ searchParams }: { searchParams?: Promise<Search> }) {
  const params = await searchParams ?? {};
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect('/login?next=/provider/calendar');

  const { data: memberships, error: membershipError } = await db.from('provider_account_memberships')
    .select('provider_account_id,role,provider_accounts!inner(id,account_name,provider_type,status)')
    .eq('user_id', user.id).eq('active', true);
  if (membershipError) return <main className="mx-auto max-w-6xl px-4 py-10"><h1 className="text-3xl font-semibold">Provider calendar</h1><p role="alert" className="card mt-5 text-sm text-danger">Provider access could not be loaded. Refresh or contact support.</p></main>;

  const accounts = (memberships ?? []).map(accountRecord).filter((item): item is NonNullable<ReturnType<typeof accountRecord>> => item !== null);
  if (!accounts.length) redirect('/provider/setup');
  if (params.account && !accounts.some(account => account.id === params.account)) {
    return <main className="mx-auto max-w-5xl px-4 py-10"><h1 className="text-3xl font-semibold">Provider calendar</h1><p role="alert" className="card mt-5 text-sm text-danger">You do not have active access to the selected independent provider account.</p><Link className="btn-ghost mt-4 inline-flex" href="/provider/calendar">Choose an accessible account</Link></main>;
  }
  if (!params.account && accounts.length > 1) {
    return <main className="mx-auto max-w-5xl px-4 py-10"><p className="eyebrow">Provider workspace</p><h1 className="mt-2 text-3xl font-semibold">Choose a provider account</h1><div className="mt-5 grid gap-3 sm:grid-cols-2">{accounts.map(account => <Link key={account.id} href={`/provider/calendar?account=${encodeURIComponent(account.id)}`} className="card hover:border-brand/40"><h2 className="font-semibold">{account.name || 'Independent provider'}</h2><p className="mt-1 text-xs capitalize text-muted">{account.role} access</p><span className="mt-3 inline-flex text-sm font-medium text-brand">Open calendar →</span></Link>)}</div></main>;
  }

  const account = accounts.find(item => item.id === params.account) ?? accounts[0];
  const { data: profile } = await db.from('professional_profiles').select('timezone').eq('provider_account_id', account.id).limit(1).maybeSingle();
  const timezone = profile?.timezone || 'Africa/Nairobi';
  const requestedWeek = validDate(params.week) ?? localDate(new Date().toISOString(), timezone);
  const weekStart = mondayOf(requestedWeek);
  const weekEnd = addDays(weekStart, 6);
  const nextWeek = addDays(weekStart, 7);
  const previousWeek = addDays(weekStart, -7);
  let from: string;
  let to: string;
  try {
    from = localMidnightUtc(weekStart, timezone);
    to = localMidnightUtc(addDays(weekEnd, 1), timezone);
  } catch {
    return <main className="mx-auto max-w-6xl px-4 py-10"><h1 className="text-3xl font-semibold">Provider calendar</h1><p role="alert" className="card mt-5 text-sm text-danger">The professional timezone is invalid. Update it in provider settings before using the calendar.</p><Link className="btn-ghost mt-4 inline-flex" href="/provider/settings">Open settings</Link></main>;
  }

  const [
    { data: summaryData, error: summaryError },
    { data: bookingData, error: bookingError },
    { data: ruleData, error: ruleError },
    { data: exceptionData, error: exceptionError },
    { data: timeOffData, error: timeOffError }
  ] = await Promise.all([
    db.rpc('get_independent_provider_schedule_summary', {
      p_provider_account_id: account.id, p_from_date: weekStart, p_to_date: weekEnd,
      p_timezone: timezone, p_professional_profile_id: null
    }),
    db.rpc('get_independent_provider_bookings', {
      p_provider_account_id: account.id, p_status: null, p_from: from, p_to: to,
      p_professional_profile_id: null, p_limit: 100, p_offset: 0
    }),
    db.from('professional_availability_rules').select('weekday,start_time,end_time')
      .eq('provider_account_id', account.id).eq('active', true).order('weekday').order('start_time'),
    db.from('professional_availability_exceptions').select('exception_date,exception_type,start_time,end_time,reason')
      .eq('provider_account_id', account.id).gte('exception_date', weekStart).lte('exception_date', weekEnd),
    db.from('professional_time_off').select('id,starts_at,ends_at,reason,status')
      .eq('provider_account_id', account.id).lt('starts_at', to).gt('ends_at', from).in('status', ['pending', 'approved'])
  ]);
  const summaries = Array.isArray(summaryData) ? summaryData as ScheduleDay[] : [];
  const bookings = Array.isArray(bookingData) ? bookingData as Booking[] : [];
  const rules = Array.isArray(ruleData) ? ruleData as AvailabilityRule[] : [];
  const exceptions = Array.isArray(exceptionData) ? exceptionData as AvailabilityException[] : [];
  const timeOff = Array.isArray(timeOffData) ? timeOffData as TimeOff[] : [];
  const summaryByDate = new Map(summaries.map(day => [day.local_date, day]));
  const bookingsByDate = new Map<string, Booking[]>();
  for (const booking of bookings) {
    const key = localDate(booking.starts_at, timezone);
    bookingsByDate.set(key, [...(bookingsByDate.get(key) ?? []), booking]);
  }
  const total = summaries.reduce((sum, day) => sum + Number(day.total || 0), 0);
  const hasMore = bookings.length >= 100;
  const dateLabel = new Intl.DateTimeFormat('en-KE', { timeZone: timezone, dateStyle: 'medium' });

  return <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
    <p className="eyebrow">{account.name || 'Independent professional'}</p>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="mt-2 text-3xl font-semibold">Calendar</h1><p className="mt-2 text-sm text-muted">Independent marketplace appointments · {timezone}</p></div>{accounts.length > 1 && <Link className="btn-ghost" href="/provider/calendar">Switch account</Link>}</div>
    <section className="card mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-muted">Week of</p><h2 className="text-lg font-semibold">{dateLabel.format(new Date(from))} – {dateLabel.format(new Date(localMidnightUtc(weekEnd, timezone)))}</h2></div><div className="flex gap-2"><Link className="btn-ghost" href={weekHref(account.id, previousWeek)}>Previous week</Link><Link className="btn-ghost" href={weekHref(account.id, localDate(new Date().toISOString(), timezone))}>Today</Link><Link className="btn-ghost" href={weekHref(account.id, nextWeek)}>Next week</Link></div></div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><div className="rounded-xl bg-canvas p-3"><p className="text-xs text-muted">Appointments</p><p className="text-2xl font-semibold tabular-nums">{total}</p></div><div className="rounded-xl bg-canvas p-3"><p className="text-xs text-muted">Pending</p><p className="text-2xl font-semibold tabular-nums">{summaries.reduce((sum, day) => sum + Number(day.pending || 0), 0)}</p></div><div className="rounded-xl bg-canvas p-3"><p className="text-xs text-muted">Confirmed / in service</p><p className="text-2xl font-semibold tabular-nums">{summaries.reduce((sum, day) => sum + Number(day.confirmed || 0) + Number(day.in_service || 0), 0)}</p></div><div className="rounded-xl bg-canvas p-3"><p className="text-xs text-muted">Completed</p><p className="text-2xl font-semibold tabular-nums">{summaries.reduce((sum, day) => sum + Number(day.completed || 0), 0)}</p></div></div>
    </section>
    {(summaryError || bookingError || ruleError || exceptionError || timeOffError) && <p role="alert" className="card mt-5 text-sm text-danger">Some calendar or availability information could not be loaded. Check your provider access and refresh the page.</p>}
    {hasMore && <p role="status" className="mt-4 rounded-xl border border-line p-3 text-sm text-muted">This week contains at least 100 appointments. The daily summary counts remain complete, but the appointment cards are capped at 100. Open the booking inbox to inspect and manage the full booking list.</p>}
    <section aria-label="Weekly appointment calendar" className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 7 }, (_, index) => {
        const date = addDays(weekStart, index);
        const summary = summaryByDate.get(date);
        const items = bookingsByDate.get(date) ?? [];
        const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
        const exception = exceptions.find(item => item.exception_date === date);
        const dayRules = rules.filter(rule => rule.weekday === weekday);
        const dayStart = localMidnightUtc(date, timezone);
        const dayEnd = localMidnightUtc(addDays(date, 1), timezone);
        const dayTimeOff = timeOff.filter(item => new Date(item.starts_at) < new Date(dayEnd) && new Date(item.ends_at) > new Date(dayStart));
        return <article key={date} className="card min-h-48">
          <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">{dayLabel(date, timezone)}</h2><span className="rounded-full bg-champagne px-2.5 py-1 text-xs text-brand">{summary?.total ?? 0}</span></div>
          <div className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-[11px] text-muted"><span>{summary?.pending ?? 0} pending</span><span>{summary?.confirmed ?? 0} confirmed</span><span>{summary?.completed ?? 0} completed</span></div>
          <section className="mt-3 rounded-lg bg-canvas p-2.5">
            <h3 className="text-xs font-semibold">Bookable hours</h3>
            {exception?.exception_type === 'closed' ? <p className="mt-1 text-xs text-muted">Closed · {exception.reason || 'Date exception'}</p>
              : exception?.exception_type === 'custom_hours' ? <p className="mt-1 text-xs text-muted">{exception.start_time?.slice(0, 5)}–{exception.end_time?.slice(0, 5)} · Custom hours</p>
              : dayRules.length ? <ul className="mt-1 space-y-0.5 text-xs text-muted">{dayRules.map((rule, index) => <li key={index}>{rule.start_time.slice(0, 5)}–{rule.end_time.slice(0, 5)}</li>)}</ul>
              : <p className="mt-1 text-xs text-muted">No regular hours set</p>}
            {dayTimeOff.length > 0 && <div className="mt-2 border-t border-line pt-2"><p className="text-xs font-medium">Time off</p><ul className="mt-1 space-y-1 text-xs text-muted">{dayTimeOff.map(item => <li key={item.id}>{time(item.starts_at, timezone)}–{time(item.ends_at, timezone)} · {item.status}{item.reason ? ` · ${item.reason}` : ''}</li>)}</ul></div>}
          </section>
          {items.length ? <ol className="mt-3 space-y-2">{items.map(item => <li key={item.id} className="rounded-lg border border-line p-2.5"><div className="flex items-start justify-between gap-2"><p className="text-sm font-medium">{time(item.starts_at, timezone)}–{time(item.ends_at, timezone)}</p><span className="text-[10px] capitalize text-muted">{item.status.replaceAll('_', ' ')}</span></div><p className="mt-1 text-sm">{item.service_name_snapshot}</p><p className="text-xs text-muted">{item.customer?.full_name || 'Customer'} · {item.delivery_mode === 'mobile' ? 'Mobile' : 'Studio'}</p>{item.location_label_snapshot && <p className="text-xs text-muted">{item.location_label_snapshot}</p>}</li>)}</ol> : <p className="mt-4 text-sm text-muted">No appointments scheduled.</p>}
        </article>;
      })}
    </section>
    <div className="mt-6 flex flex-wrap gap-3"><Link className="btn-ghost" href="/provider/bookings">Open booking inbox</Link><Link className="btn-ghost" href="/provider/settings">Manage availability</Link></div>
  </main>;
}
