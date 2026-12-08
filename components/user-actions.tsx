'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmDialog } from '@/components/ui/dialog';

const ROLES = ['customer', 'staff', 'receptionist', 'manager', 'admin'];
type Pending = { title: string; text: string; confirm: string; body: { role?: string; suspended?: boolean }; danger: boolean };

export function UserActions({ id, name, role, suspended, canPromoteAdmin = false }: { id: string; name: string; role: string; suspended: boolean; canPromoteAdmin?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    if (!pending) return;
    setBusy(true); setError('');
    const r = await fetch(`/api/v1/admin/users/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pending.body) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { setPending(null); router.refresh(); } else { setError(j.error?.message ?? 'Could not update.'); setPending(null); }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={`Role for ${name}`} className="field !min-h-9 !w-auto !py-1 !text-xs" value={role} disabled={busy}
          onChange={(e) => e.target.value !== role && setPending({
            title: `Change role to ${e.target.value}?`, danger: e.target.value === 'admin',
            text: e.target.value === 'admin' ? `${name} will get full control of the whole system.`
              : e.target.value === 'staff' ? `${name} becomes a stylist. Set their services and hours in Team.` : e.target.value === 'receptionist' ? `${name} can collect cash and manage the assigned branch till, but will not receive manager permissions.` : `${name} will be a ${e.target.value}.`,
            confirm: 'Change role', body: { role: e.target.value }
          })}>
          {ROLES.filter(r => r !== 'admin' || canPromoteAdmin).map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <button className={`btn-ghost !min-h-9 !px-4 text-xs ${suspended ? '' : 'text-danger'}`} disabled={busy}
          onClick={() => setPending(suspended
            ? { title: 'Restore salon access?', text: `${name} can sign in again.`, confirm: 'Restore salon access', body: { suspended: false }, danger: false }
            : { title: 'Deactivate salon access?', text: `${name} will lose access to this salon. This does not suspend their global platform account. Any upcoming bookings they hold may need to be reassigned or resolved.`, confirm: 'Deactivate salon access', body: { suspended: true }, danger: true })}>
          {suspended ? 'Restore salon access' : 'Deactivate salon access'}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 max-w-xs text-xs text-danger">{error}</p>}
      <ConfirmDialog open={!!pending} title={pending?.title ?? ''} description={pending?.text} confirmLabel={pending?.confirm}
        danger={!!pending?.danger} busy={busy} onConfirm={run} onCancel={() => setPending(null)} />
    </div>
  );
}
