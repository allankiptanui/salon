'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

type Candidate = { id: string; name: string; email: string | null; role: string; receptionistAccess: boolean; branchIds: string[] };
type Branch = { id: string; name: string; code: string };

export function ReceptionistOnboarding({ candidates, branches }: { candidates: Candidate[]; branches: Branch[] }) {
  const router = useRouter();
  const [userId, setUserId] = useState(candidates[0]?.id ?? '');
  const [accountQuery, setAccountQuery] = useState('');
  const selected = candidates.find(x => x.id === userId);
  const [branchIds, setBranchIds] = useState<string[]>(selected?.branchIds ?? (branches[0] ? [branches[0].id] : []));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [active, setActive] = useState(candidates[0]?.receptionistAccess ?? false);
  const eligible = useMemo(() => candidates.filter(x => x.role !== 'owner' && x.role !== 'admin'), [candidates]);

  function chooseAccount(id: string) {
    setUserId(id);
    setAccountQuery('');
    const candidate = candidates.find(x => x.id === id);
    setBranchIds(candidate?.branchIds.length ? candidate.branchIds : (branches[0] ? [branches[0].id] : []));
    setActive(candidate?.receptionistAccess ?? false);
    setMessage('');
    setError('');
  }
  function toggleBranch(id: string, checked: boolean) {
    setBranchIds(current => checked ? [...new Set([...current, id])] : current.filter(x => x !== id));
  }
  async function save() {
    setBusy(true); setMessage(''); setError('');
    try {
      const response = await fetch('/api/v1/admin/receptionists', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, branchIds, active })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error?.message ?? 'Could not update receptionist access.');
      setMessage(active ? 'Receptionist role enabled and branch assignments saved.' : 'Receptionist role removed. The account remains a salon customer.');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update access.');
    } finally { setBusy(false); }
  }

  return <section className="card space-y-4">
    <div>
      <h2 className="font-semibold">Receptionist role &amp; branch access</h2>
      <p className="mt-1 text-sm text-muted">Select an existing salon account and assign the branches it can serve. Receptionist role access is separate from the person’s overall salon account access. Every change is recorded in the audit log.</p>
    </div>
    {!eligible.length || !branches.length ? <p className="text-sm text-muted">{!eligible.length ? 'No eligible salon accounts found.' : 'Create an active branch before granting receptionist access.'}</p> : <>
      <div className="space-y-2">
        <label className="block text-sm" htmlFor="receptionist-account-search">Find an existing account</label>
        <input id="receptionist-account-search" className="field w-full" type="search" value={accountQuery}
          onChange={event => setAccountQuery(event.target.value)} placeholder="Search by name or email…" autoComplete="off" />
        {selected && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/30 bg-brand/5 p-3">
          <div className="min-w-0"><p className="truncate text-sm font-medium">{selected.name}</p><p className="truncate text-xs text-muted">{selected.email ?? 'No email'} · {selected.role}</p></div>
          <span className="shrink-0 text-xs text-brand">Selected account</span>
        </div>}
        {accountQuery.trim() && <div className="max-h-56 overflow-y-auto rounded-xl border border-line bg-card" role="listbox" aria-label="Matching salon accounts">
          {eligible.filter(candidate => [candidate.name, candidate.email ?? ''].some(value => value.toLocaleLowerCase().includes(accountQuery.trim().toLocaleLowerCase())))
            .slice(0, 12).map(candidate => <button key={candidate.id} type="button" role="option" aria-selected={candidate.id === userId}
              onClick={() => chooseAccount(candidate.id)} className={`flex w-full items-center justify-between gap-3 border-b border-line px-3 py-2.5 text-left last:border-b-0 hover:bg-brand/5 ${candidate.id === userId ? 'bg-brand/5' : ''}`}>
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{candidate.name}</span><span className="block truncate text-xs text-muted">{candidate.email ?? 'No email'}</span></span>
              <span className="shrink-0 rounded-full bg-fg/5 px-2 py-1 text-[11px] capitalize text-muted">{candidate.role}</span>
            </button>)}
          {!eligible.some(candidate => [candidate.name, candidate.email ?? ''].some(value => value.toLocaleLowerCase().includes(accountQuery.trim().toLocaleLowerCase()))) &&
            <p className="p-3 text-sm text-muted">No matching accounts. Register the person first, then refresh this page.</p>}
        </div>}
        <p className="text-xs text-muted">Start typing to find an account. Results are limited to the first 12 matches.</p>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Assigned branches</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {branches.map(branch => <label key={branch.id} className="flex items-center gap-2 rounded-lg border border-fg/10 p-3 text-sm">
            <input type="checkbox" checked={branchIds.includes(branch.id)} onChange={e => toggleBranch(branch.id, e.target.checked)} />
            <span>{branch.name} <span className="text-muted">({branch.code})</span></span>
          </label>)}
        </div>
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} />
        Receptionist role active
      </label>
      <p className="text-xs text-muted">Turn this off to remove receptionist permissions and return the account to customer access in this salon. It does not disable the person’s salon account. To block all access to this salon, use “Deactivate salon access” in the user list.</p>
      <div><button type="button" className="btn" disabled={busy || !userId || (active && branchIds.length === 0) || (!active && selected?.role !== 'receptionist')} onClick={() => void save()}>{busy ? 'Saving…' : active ? (selected?.role === 'receptionist' ? 'Update receptionist access' : 'Grant receptionist access') : 'Remove receptionist role'}</button></div>
    </>}
    {message && <p role="status" className="text-sm text-success">{message}</p>}
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    <div className="border-t border-line pt-3 text-sm text-muted">
      <p className="font-medium text-fg">Need a new staff account?</p>
      <p>Create the person’s account through the salon’s existing email-and-password sign-up flow first, then refresh this page and select that account here. <Link href="/signup" className="underline">Open account registration</Link>. This workflow does not send invitation emails or create passwords, because salon email-domain delivery is not configured yet.</p>
    </div>
  </section>;
}
