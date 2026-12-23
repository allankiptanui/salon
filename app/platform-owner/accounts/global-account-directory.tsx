'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

type Account = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  suspendedAt: string | null;
  createdAt: string | null;
};

export function GlobalAccountDirectory({ initialAccounts }: { initialAccounts: Account[] }) {
  const router = useRouter();
  const [accounts, setAccounts] = useState(initialAccounts);
  const [query, setQuery] = useState('');
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');

  const visible = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (!term) return accounts;
    return accounts.filter(account =>
      [account.name, account.email, account.phone, account.id, account.role]
        .some(value => (value ?? '').toLocaleLowerCase().includes(term))
    );
  }, [accounts, query]);

  async function changeAccess(account: Account) {
    if (busy) return;
    const reason = (reasons[account.id] ?? '').trim();
    if (reason.length < 12 || reason.length > 1000) {
      setMessage('Enter an explanation of at least twelve characters.');
      return;
    }

    const suspended = !account.suspendedAt;
    const action = suspended ? 'suspend' : 'restore';
    if (!window.confirm(`Confirm global ${action} for ${account.name}?`)) return;

    setBusy(account.id);
    setMessage('');
    try {
      const response = await fetch('/api/platform-owner/global-suspension', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: account.id, suspended, reason })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error?.message ?? 'Global account access could not be updated.');
      }

      setAccounts(current => current.map(item => item.id === account.id
        ? { ...item, suspendedAt: suspended ? new Date().toISOString() : null }
        : item
      ));
      setReasons(current => ({ ...current, [account.id]: '' }));
      setMessage(suspended
        ? 'Global account suspension recorded.'
        : 'Global account access restored and recorded.');
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Global account access could not be updated.');
    } finally {
      setBusy('');
    }
  }

  return (
    <section className="mt-6 space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">
        Global suspension blocks access across Lilland products. It does not delete an account, deactivate a Salon membership, cancel appointments or alter financial history. Each operation requires a reason and an MFA-verified platform-owner session.
      </div>
      <label className="block">
        <span className="sr-only">Search platform accounts</span>
        <input className="field w-full" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by name, email, phone or account ID" />
      </label>
      <p className="text-sm text-muted">{visible.length} of {accounts.length} active, non-deleted accounts</p>
      {message && <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm">{message}</p>}
      {!visible.length ? (
        <div className="rounded-2xl border border-line p-8 text-center text-sm text-muted">No matching accounts.</div>
      ) : (
        <ul className="space-y-3">
          {visible.map(account => (
            <li key={account.id} className="rounded-2xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-semibold">{account.name}</h2>
                  <p className="mt-1 break-all text-sm text-muted">{account.email ?? 'No email'} · {account.phone ?? 'No phone'}</p>
                  <p className="mt-1 text-xs text-muted">Compatibility profile role: {account.role} · ID: {account.id}</p>
                </div>
                <span className={account.suspendedAt
                  ? 'rounded-full bg-danger/10 px-3 py-1 text-xs text-danger'
                  : 'rounded-full bg-ok/10 px-3 py-1 text-xs text-ok'
                }>
                  {account.suspendedAt ? 'Globally suspended' : 'Global access active'}
                </span>
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                <label className="min-w-0 flex-1 text-xs text-muted">
                  Reason for {account.suspendedAt ? 'restoration' : 'suspension'}
                  <textarea
                    className="field mt-1 min-h-20 w-full"
                    value={reasons[account.id] ?? ''}
                    maxLength={1000}
                    onChange={event => setReasons(current => ({ ...current, [account.id]: event.target.value }))}
                    placeholder="Record the reason for this platform-wide access decision."
                  />
                </label>
                <button
                  type="button"
                  className={account.suspendedAt ? 'btn-ghost' : 'btn-ghost text-danger'}
                  disabled={!!busy}
                  onClick={() => void changeAccess(account)}
                >
                  {busy === account.id ? 'Saving…' : account.suspendedAt ? 'Restore global access' : 'Suspend globally'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
