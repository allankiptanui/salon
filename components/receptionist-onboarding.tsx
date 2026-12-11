'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

type Candidate = { id: string; name: string; email: string | null; role: string; active: boolean; branchIds: string[] };
type Branch = { id: string; name: string; code: string };

export function ReceptionistOnboarding({ candidates, branches }: { candidates: Candidate[]; branches: Branch[] }) {
  const router = useRouter();
  const [userId, setUserId] = useState(candidates[0]?.id ?? '');
  const selected = candidates.find(x => x.id === userId);
  const [branchIds, setBranchIds] = useState<string[]>(selected?.branchIds ?? (branches[0] ? [branches[0].id] : []));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [active, setActive] = useState(true);
  const eligible = useMemo(() => candidates.filter(x => x.role !== 'owner' && x.role !== 'admin'), [candidates]);

  function chooseAccount(id: string) {
    setUserId(id);
    const candidate = candidates.find(x => x.id === id);
    setBranchIds(candidate?.branchIds.length ? candidate.branchIds : (branches[0] ? [branches[0].id] : []));
    setActive(candidate?.active ?? true);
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
      setMessage(active ? 'Receptionist access granted and branch assignments saved.' : 'Receptionist access deactivated.');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update access.');
    } finally { setBusy(false); }
  }

  return <section className="card space-y-4">
    <div>
      <h2 className="font-semibold">Receptionist access</h2>
      <p className="mt-1 text-sm text-muted">Select an existing salon account, assign one or more branches and activate or deactivate its receptionist access. Every change is recorded in the audit log.</p>
    </div>
    {!eligible.length || !branches.length ? <p className="text-sm text-muted">{!eligible.length ? 'No eligible salon accounts found.' : 'Create an active branch before granting receptionist access.'}</p> : <>
      <label className="block text-sm">Existing account
        <select className="field mt-1 w-full" value={userId} onChange={e => chooseAccount(e.target.value)}>
          {eligible.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.name} · {candidate.email ?? 'No email'} · {candidate.role}</option>)}
        </select>
      </label>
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
        Active receptionist access
      </label>
      <p className="text-xs text-muted">When active, at least one branch must be selected. Deactivating access removes all active branch assignments without deleting the account or its history.</p>
      <div><button type="button" className="btn" disabled={busy || !userId || (active && branchIds.length === 0)} onClick={() => void save()}>{busy ? 'Saving…' : active ? 'Grant / update access' : 'Deactivate access'}</button></div>
    </>}
    {message && <p role="status" className="text-sm text-success">{message}</p>}
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    <div className="border-t border-line pt-3 text-sm text-muted">
      <p className="font-medium text-fg">Need a new staff account?</p>
      <p>Create the person’s account through the salon’s existing email-and-password sign-up flow first, then refresh this page and select that account here. <Link href="/signup" className="underline">Open account registration</Link>. This workflow does not send invitation emails or create passwords, because salon email-domain delivery is not configured yet.</p>
    </div>
  </section>;
}
