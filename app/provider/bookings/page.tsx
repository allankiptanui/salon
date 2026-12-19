import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { IndependentProviderBookings } from '@/components/independent-provider-bookings';

export const metadata: Metadata = { title: 'Independent provider bookings' };
export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;
const STATUSES = ['pending', 'confirmed', 'in_service', 'completed', 'cancelled', 'no_show'] as const;

type Search = { account?: string; status?: string; page?: string };

function accountRecord(row: any) {
  const account = Array.isArray(row.provider_accounts) ? row.provider_accounts[0] : row.provider_accounts;
  if (!account || account.provider_type !== 'independent' || account.status !== 'active') return null;
  return {
    id: row.provider_account_id as string,
    name: account.account_name as string | null,
    role: row.role as string
  };
}

function pageHref(accountId: string, status: string, page: number) {
  const query = new URLSearchParams({ account: accountId });
  if (status) query.set('status', status);
  query.set('page', String(page));
  return `/provider/bookings?${query.toString()}`;
}

export default async function ProviderBookingsPage({ searchParams }: { searchParams?: Promise<Search> }) {
  const params = await searchParams ?? {};
  const requestedPage = Number(params.page);
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(10000, requestedPage)) : 1;
  const status = STATUSES.includes(params.status as (typeof STATUSES)[number]) ? params.status! : '';

  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect('/login?next=/provider/bookings');

  const { data: memberships, error: membershipError } = await db.from('provider_account_memberships')
    .select('provider_account_id,role,provider_accounts!inner(id,account_name,provider_type,status)')
    .eq('user_id', user.id).eq('active', true);

  if (membershipError) {
    return <main className="mx-auto max-w-5xl px-4 py-10"><h1 className="text-3xl font-semibold">Provider bookings</h1><p role="alert" className="card mt-5 text-sm text-danger">Provider access could not be loaded. Please refresh or contact support.</p></main>;
  }

  const accounts = (memberships ?? []).map(accountRecord).filter((item): item is NonNullable<ReturnType<typeof accountRecord>> => item !== null);
  if (!accounts.length) {
    const { count: salonMembershipCount, error: salonMembershipError } = await db.from('salon_memberships')
      .select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('active', true);
    const isSalonEmployee = !salonMembershipError && (salonMembershipCount ?? 0) > 0;
    return <main className="mx-auto max-w-5xl px-4 py-10"><p className="eyebrow">Provider workspace</p><h1 className="mt-2 text-3xl font-semibold">Provider bookings</h1><div className="card mt-6"><h2 className="font-semibold">{isSalonEmployee ? 'Your salon bookings are managed separately' : 'No active independent provider account'}</h2><p className="mt-2 text-sm text-muted">{isSalonEmployee ? 'Your stylist role and appointments at the salon remain in the salon workspace. You do not need an independent provider account for salon employment. If you also accept private bookings outside the salon, you can create a separate independent provider account.' : 'Create or activate an independent professional account before managing marketplace bookings.'}</p><div className="mt-4 flex flex-wrap gap-3">{isSalonEmployee && <Link className="btn-ghost inline-flex" href="/app">Open salon workspace</Link>}<Link className="btn inline-flex" href="/provider/setup">{isSalonEmployee ? 'Set up separate independent work' : 'Set up independent provider account'}</Link></div></div></main>;
  }

  if (params.account && !accounts.some(account => account.id === params.account)) {
    return <main className="mx-auto max-w-5xl px-4 py-10"><h1 className="text-3xl font-semibold">Provider bookings</h1><p role="alert" className="card mt-5 text-sm text-danger">You do not have active access to the selected independent provider account.</p><Link className="btn-ghost mt-4 inline-flex" href="/provider/bookings">Choose an accessible account</Link></main>;
  }

  if (!params.account && accounts.length > 1) {
    return <main className="mx-auto max-w-5xl px-4 py-10"><p className="eyebrow">Provider workspace</p><h1 className="mt-2 text-3xl font-semibold">Choose a provider account</h1><p className="mt-2 text-sm text-muted">Select the independent provider account whose bookings you want to manage.</p><div className="mt-5 grid gap-3 sm:grid-cols-2">{accounts.map(account => <Link key={account.id} href={pageHref(account.id, '', 1)} className="card hover:border-brand/40"><h2 className="font-semibold">{account.name || 'Independent provider'}</h2><p className="mt-1 text-xs capitalize text-muted">{account.role} access</p><span className="mt-3 inline-flex text-sm font-medium text-brand">Open bookings →</span></Link>)}</div></main>;
  }

  const account = accounts.find(item => item.id === params.account) ?? accounts[0];
  const canManage = ['owner', 'admin', 'manager'].includes(account.role);
  const [{ data, error }, { data: profile }] = await Promise.all([
    db.rpc('get_independent_provider_bookings', {
      p_provider_account_id: account.id,
      p_status: status || null,
      p_from: null,
      p_to: null,
      p_professional_profile_id: null,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE
    }),
    db.from('professional_profiles').select('timezone').eq('provider_account_id', account.id).eq('user_id', user.id).maybeSingle()
  ]);
  const rows = Array.isArray(data) ? data : [];
  const timezone = profile?.timezone || 'Africa/Nairobi';
  const hasNext = rows.length === PAGE_SIZE;

  return <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
    <p className="eyebrow">{account.name || 'Independent professional'}</p>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="mt-2 text-3xl font-semibold">Provider bookings</h1><p className="mt-2 text-sm text-muted">Review booking requests, manage accepted appointments and inspect booking history.</p></div>{accounts.length > 1 && <Link className="btn-ghost" href="/provider/bookings">Switch account</Link>}</div>
    <form method="get" className="card mt-6 flex flex-wrap items-end gap-3">
      <input type="hidden" name="account" value={account.id} />
      <div className="min-w-48 flex-1"><label htmlFor="booking-status" className="label">Booking status</label><select id="booking-status" name="status" defaultValue={status} className="field"><option value="">All statuses</option>{STATUSES.map(value => <option key={value} value={value}>{value.replace('_', ' ')}</option>)}</select></div>
      <button className="btn" type="submit">Apply filter</button>
      <Link className="btn-ghost" href={pageHref(account.id, '', 1)}>Clear</Link>
    </form>
    <div className="mb-5 mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted">Page {page} · Showing up to {PAGE_SIZE} bookings · Times shown in {timezone}</p>{!canManage && <p className="text-xs text-muted">Read-only account access</p>}</div>
    {error ? <p role="alert" className="card text-sm text-danger">Bookings could not be loaded. Check your active provider membership and try again.</p> : <IndependentProviderBookings accountId={account.id} initial={rows} canManage={canManage} timezone={timezone} />}
    <nav aria-label="Booking pages" className="mt-6 flex items-center justify-between"><span className="text-xs text-muted">Booking list pagination</span><div className="flex gap-2">{page > 1 && <Link className="btn-ghost" href={pageHref(account.id, status, page - 1)}>Previous</Link>}{hasNext && <Link className="btn-ghost" href={pageHref(account.id, status, page + 1)}>Next</Link>}</div></nav>
  </main>;
}
