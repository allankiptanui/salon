'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Search, UserRound, ShieldCheck, ShieldAlert, X, ArrowUpRight, ArrowDownUp, CalendarDays, ChevronLeft, ChevronRight, Mail, Phone, SlidersHorizontal, Users } from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';

type Account = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  suspendedAt: string | null;
  createdAt: string;
};

type ApiResult = {
  account?: { user_id?: string; suspended?: boolean; audit_event_id?: string };
  error?: { code?: string; message?: string };
};

type SortOption = 'newest' | 'oldest' | 'name' | 'role';
const PAGE_SIZE = 12;

function date(value: string | null) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeZone: 'Africa/Nairobi' }).format(parsed);
}

function AccessState({ suspended }: { suspended: boolean }) {
  return suspended
    ? <span className="badge border border-danger/25 bg-danger/10 text-danger"><ShieldAlert size={13} aria-hidden /> Suspended globally</span>
    : <span className="badge border border-ok/25 bg-ok/10 text-ok"><ShieldCheck size={13} aria-hidden /> Active globally</span>;
}

export function GlobalAccountDirectory({ initialAccounts }: { initialAccounts: Account[] }) {
  const router = useRouter();
  const accounts = initialAccounts;
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [role, setRole] = useState('all');
  const [sort, setSort] = useState<SortOption>('newest');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAccessForm, setShowAccessForm] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const roleOptions = useMemo(() => [...new Set(accounts.map((account) => account.role))].sort(), [accounts]);
  const suspendedCount = useMemo(() => accounts.filter((account) => Boolean(account.suspendedAt)).length, [accounts]);
  const activeCount = accounts.length - suspendedCount;
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('en');
    const rows = accounts.filter((account) => {
      const suspended = Boolean(account.suspendedAt);
      const matchesStatus = status === 'all' || (status === 'suspended' ? suspended : !suspended);
      const matchesRole = role === 'all' || account.role === role;
      const matchesSearch = !term || [
        account.name, account.email ?? '', account.phone ?? '', account.id, account.role
      ].some((value) => value.toLocaleLowerCase('en').includes(term));
      return matchesStatus && matchesRole && matchesSearch;
    });
    return rows.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id);
      if (sort === 'role') return a.role.localeCompare(b.role, 'en') || a.name.localeCompare(b.name, 'en');
      const difference = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return sort === 'oldest' ? difference : -difference;
    });
  }, [accounts, query, status, role, sort]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const selected = accounts.find((account) => account.id === selectedId) ?? null;

  function clearFilters() {
    setQuery('');
    setStatus('all');
    setRole('all');
    setSort('newest');
    setPage(1);
  }

  function closeDetails() {
    if (busy) return;
    setSelectedId(null);
    setShowAccessForm(false);
    setReason('');
    setNotice(null);
  }

  function beginAccessChange() {
    setShowAccessForm(true);
    setReason('');
    setNotice(null);
  }

  async function submitAccessChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || busy || reason.trim().length < 12 || reason.trim().length > 1000) return;
    const nextSuspended = !selected.suspendedAt;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch('/api/platform-owner/global-suspension', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId: selected.id, suspended: nextSuspended, reason: reason.trim() })
      });
      const result = await response.json().catch(() => ({})) as ApiResult;
      if (!response.ok) {
        setNotice({ tone: 'error', text: result.error?.message ?? 'Global account access could not be updated.' });
        return;
      }
      if (!result.account || result.account.user_id !== selected.id || result.account.suspended !== nextSuspended) {
        setNotice({ tone: 'error', text: 'The server response could not confirm the requested account state. Refresh and verify the account before retrying.' });
        return;
      }
      setNotice({ tone: 'success', text: nextSuspended ? 'Global access suspension was confirmed.' : 'Global access restoration was confirmed.' });
      setShowAccessForm(false);
      setReason('');
      router.refresh();
    } catch {
      setNotice({ tone: 'error', text: 'The service could not be reached. Refresh the account state before retrying; do not assume the action completed.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="account-directory-heading" className="space-y-5">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Identity and access</p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-2"><div>
          <h2 id="account-directory-heading" className="font-display text-2xl font-semibold">Global account directory</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">Find a Lilland identity, review its global authentication state and inspect the contact details available to this owner view.</p>
        </div><span className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1.5 text-[11px] font-medium text-muted"><ShieldCheck size={13} aria-hidden /> Owner-only workspace</span></div>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4 shadow-sm"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-medium text-muted">Profiles loaded</p><p className="mt-2 text-2xl font-semibold tabular-nums">{accounts.length}</p><p className="mt-1 text-[11px] text-muted">Current server result</p></div><Users size={19} className="text-muted" aria-hidden /></div></article>
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4 shadow-sm"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-medium text-muted">Active globally</p><p className="mt-2 text-2xl font-semibold tabular-nums">{activeCount}</p><p className="mt-1 text-[11px] text-muted">Authentication not suspended</p></div><ShieldCheck size={19} className="text-ok" aria-hidden /></div></article>
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4 shadow-sm"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-medium text-muted">Suspended globally</p><p className="mt-2 text-2xl font-semibold tabular-nums">{suspendedCount}</p><p className="mt-1 text-[11px] text-muted">Platform-wide access blocked</p></div><ShieldAlert size={19} className="text-danger" aria-hidden /></div></article>
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4 shadow-sm"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-medium text-muted">Profile roles</p><p className="mt-2 text-2xl font-semibold tabular-nums">{roleOptions.length}</p><p className="mt-1 text-[11px] text-muted">Roles in this result</p></div><SlidersHorizontal size={19} className="text-muted" aria-hidden /></div></article>
      </div>
      <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-[#172B2A] px-4 py-3 text-white sm:px-5"><div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#D8C49B]">Directory search</p><p className="mt-1 text-sm font-medium">Search and refine loaded identities</p></div><span className="text-xs text-white/65">{accounts.length} profiles in current result</span></div>
        <div className="p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="min-w-0 flex-1 text-sm font-medium" htmlFor="global-account-search">
            Search accounts
            <span className="relative mt-1 block">
              <Search size={17} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input id="global-account-search" className="field pl-10" type="search" value={query}
                onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Name, email, phone, role or account ID" />
            </span>
          </label>
          <label className="text-sm font-medium" htmlFor="global-account-status">
            Access status
            <select id="global-account-status" className="field mt-1 lg:w-48" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="all">All accounts</option>
              <option value="active">Active globally</option>
              <option value="suspended">Suspended globally</option>
            </select>
          </label>
          <label className="text-sm font-medium" htmlFor="global-account-role">
            Profile role
            <select id="global-account-role" className="field mt-1" value={role} onChange={(event) => { setRole(event.target.value); setPage(1); }}>
              <option value="all">All roles</option>
              {roleOptions.map((option) => <option key={option} value={option}>{option.replace(/_/g, ' ')}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium" htmlFor="global-account-sort">
            <span className="inline-flex items-center gap-1.5">Sort by <ArrowDownUp size={13} aria-hidden className="text-muted" /></span>
            <select id="global-account-sort" className="field mt-1" value={sort} onChange={(event) => { setSort(event.target.value as SortOption); setPage(1); }}>
              <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name A–Z</option><option value="role">Profile role</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <p className="text-sm font-medium" aria-live="polite">{filtered.length} matching profiles <span className="ml-1 font-normal text-muted">· showing {pageRows.length} on this page</span></p>
          {(query || status !== 'all' || role !== 'all' || sort !== 'newest') && <button type="button" className="action-link" onClick={clearFilters}><X size={14} aria-hidden /> Clear search and filters</button>}
        </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card px-6 py-12 text-center">
          <UserRound size={28} className="mx-auto text-muted" aria-hidden />
          <h2 className="mt-3 font-semibold">No matching accounts</h2>
          <p className="mt-1 text-sm text-muted">Change the search text or clear one or more filters.</p>
          <button type="button" className="btn-ghost mt-4" onClick={() => { setQuery(''); setStatus('all'); setRole('all'); }}>Clear filters</button>
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-2xl border border-line bg-card md:block">
            <div className="table-wrap border-0 rounded-none">
              <table className="table-clean min-w-[980px]">
                <caption className="sr-only">Global account identities and authentication status</caption>
                <thead><tr><th scope="col">Account</th><th scope="col">Contact</th><th scope="col">Profile</th><th scope="col">Global access</th><th scope="col">Created</th><th scope="col"><span className="sr-only">Details</span></th></tr></thead>
                <tbody>
                  {pageRows.map((account) => (
                    <tr key={account.id}>
                      <td>
                        <span className="block font-medium">{account.name}</span>
                        <span className="block text-xs text-muted">{account.id}</span>
                      </td>
                      <td>
                        <span className="block">{account.email ?? 'No email recorded'}</span>
                        <span className="block text-xs text-muted">{account.phone ?? 'No phone recorded'}</span>
                      </td>
                      <td className="capitalize">{account.role.replace(/_/g, ' ')}</td>
                      <td><AccessState suspended={Boolean(account.suspendedAt)} /></td>
                      <td className="whitespace-nowrap text-muted">{date(account.createdAt)}</td>
                      <td className="text-right">
                        <button type="button" className="action-link" onClick={() => { setSelectedId(account.id); setNotice(null); }}>
                          View <ArrowUpRight size={14} aria-hidden />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <ul className="grid gap-3 sm:grid-cols-2 md:hidden">
            {pageRows.map((account) => (
              <li key={account.id} className="card !p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words font-semibold">{account.name}</p>
                    <p className="mt-0.5 break-all text-xs text-muted">{account.email ?? 'No email recorded'}</p>
                  </div>
                  <AccessState suspended={Boolean(account.suspendedAt)} />
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                  <div><dt className="text-muted">Profile</dt><dd className="mt-0.5 capitalize font-medium">{account.role.replace(/_/g, ' ')}</dd></div>
                  <div><dt className="text-muted">Created</dt><dd className="mt-0.5 font-medium">{date(account.createdAt)}</dd></div>
                  <div className="col-span-2"><dt className="text-muted">Account ID</dt><dd className="mt-0.5 break-all font-medium">{account.id}</dd></div>
                </dl>
                <button type="button" className="btn-ghost mt-4 w-full" onClick={() => { setSelectedId(account.id); setNotice(null); }}>
                  View account details
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {filtered.length > 0 && (
        <nav aria-label="Account directory pagination" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3">
          <p className="text-xs text-muted">Page {currentPage} of {pageCount} · {filtered.length} matching profiles</p>
          <div className="flex items-center gap-2">
            <button type="button" className="btn-ghost min-h-10" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={15} aria-hidden /> Previous</button>
            <button type="button" className="btn-ghost min-h-10" disabled={currentPage >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next <ChevronRight size={15} aria-hidden /></button>
          </div>
        </nav>
      )}
      <p className="text-xs leading-relaxed text-muted">Scope note: the server supplies up to the latest 500 non-deleted profiles and excludes the signed-in Platform Owner. Search, sorting and pagination operate only on that loaded result; this is not an unbounded identity search. Salon memberships and branch assignments are not queried or changed here.</p>

      <Dialog open={Boolean(selected)} onClose={closeDetails} labelledBy="global-account-detail-title" variant="full">
        {selected && (
          <div className="mx-auto max-h-[94dvh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-line bg-card shadow-lifted">
            <div className="flex items-start justify-between gap-3 rounded-t-3xl bg-[#172B2A] p-5 text-white sm:p-6">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#D8C49B]">Global account record</p>
                <h2 id="global-account-detail-title" className="mt-1 break-words font-display text-2xl font-semibold">{selected.name}</h2>
                <p className="mt-1 break-all text-xs text-white/55">{selected.id}</p>
              </div>
              <button type="button" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 text-white/80 hover:bg-white/10" onClick={closeDetails} aria-label="Close account details" disabled={busy}>
                <X size={18} aria-hidden />
              </button>
            </div>
            <div className="space-y-5 p-4 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <AccessState suspended={Boolean(selected.suspendedAt)} />
              <span className="badge bg-fg/5 capitalize text-muted">{selected.role.replace(/_/g, ' ')}</span>
            </div>
            <dl className="mt-5 grid gap-3 rounded-xl border border-line p-4 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-muted">Email</dt><dd className="mt-1 break-all font-medium">{selected.email ? <a className="inline-flex items-center gap-2 text-brand underline-offset-4 hover:underline" href={'mailto:' + selected.email}><Mail size={14} aria-hidden />{selected.email}</a> : 'Not recorded'}</dd></div>
              <div><dt className="text-xs text-muted">Phone</dt><dd className="mt-1 font-medium">{selected.phone ? <a className="inline-flex items-center gap-2 text-brand underline-offset-4 hover:underline" href={'tel:' + selected.phone}><Phone size={14} aria-hidden />{selected.phone}</a> : 'Not recorded'}</dd></div>
              <div><dt className="text-xs text-muted">Created</dt><dd className="mt-1 inline-flex items-center gap-2 font-medium"><CalendarDays size={14} aria-hidden className="text-muted" />{date(selected.createdAt)}</dd></div>
              <div><dt className="text-xs text-muted">Global suspension date</dt><dd className="mt-1 font-medium">{date(selected.suspendedAt)}</dd></div>
            </dl>
            <div className="mt-5 rounded-xl border border-line bg-bg/60 p-4">
              <h3 className="font-semibold">Global access control</h3>
              <p className="mt-1 text-sm text-muted">
                {selected.suspendedAt
                  ? 'Restoring global access allows this account to authenticate across Lilland products, subject to each product’s own membership and authorization rules.'
                  : 'Suspension blocks authentication across Lilland products. It does not delete this account, deactivate Salon membership, cancel bookings or modify financial history.'}
              </p>
              {!showAccessForm ? (
                <button type="button" className={selected.suspendedAt ? 'btn mt-4 w-full' : 'btn btn-danger mt-4 w-full'}
                  onClick={beginAccessChange}>
                  {selected.suspendedAt ? 'Review global access restoration' : 'Review global access suspension'}
                </button>
              ) : (
                <form onSubmit={submitAccessChange} className="mt-4 space-y-3">
                  <div className="rounded-lg border border-gold/40 bg-champagne/40 p-3 text-sm">
                    <p className="font-semibold">{selected.suspendedAt ? 'Restore global access?' : 'Suspend global access?'}</p>
                    <p className="mt-1 text-xs text-muted">This is a privileged platform-wide action. A reason of 12–1,000 characters is required and the server will enforce Platform Owner MFA authorization.</p>
                  </div>
                  <label htmlFor="global-access-reason" className="block text-sm font-medium">
                    Reason for {selected.suspendedAt ? 'restoration' : 'suspension'}
                    <textarea id="global-access-reason" className="field mt-1" rows={4} minLength={12} maxLength={1000}
                      required value={reason} onChange={(event) => setReason(event.target.value)}
                      aria-describedby="global-access-reason-help" />
                  </label>
                  <div id="global-access-reason-help" className="flex justify-between gap-2 text-xs text-muted">
                    <span>At least 12 characters. Be specific and factual.</span><span>{reason.trim().length}/1000</span>
                  </div>
                  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <button type="button" className="btn-ghost" disabled={busy} onClick={() => { setShowAccessForm(false); setReason(''); }}>Go back</button>
                    <button type="submit" disabled={busy || reason.trim().length < 12 || reason.trim().length > 1000}
                      className={selected.suspendedAt ? 'btn' : 'btn btn-danger'}>
                      {busy ? 'Submitting…' : selected.suspendedAt ? 'Confirm restoration' : 'Confirm suspension'}
                    </button>
                  </div>
                </form>
              )}
              {notice && (
                <p className={'mt-3 rounded-lg border p-3 text-sm ' + (notice.tone === 'success'
                  ? 'border-ok/25 bg-ok/10 text-ok' : 'border-danger/25 bg-danger/5 text-danger')}
                  role={notice.tone === 'error' ? 'alert' : 'status'} aria-live={notice.tone === 'error' ? 'assertive' : 'polite'}>
                  {notice.text}
                </p>
              )}
            </div>
            <p className="text-xs leading-relaxed text-muted">This detail view covers global identity and authentication only. Salon membership status, branch assignments, bookings and billing records are not loaded here and are not altered by the global access control.</p>
            </div>
          </div>
        )}
      </Dialog>
    </section>
  );
}
