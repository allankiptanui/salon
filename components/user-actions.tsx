'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';

const ROLES = ['customer', 'staff', 'receptionist', 'manager', 'admin'];
type Pending = { title: string; text: string; confirm: string; body: { role?: string; suspended?: boolean }; danger: boolean };

export function UserActions({ id, name, role, suspended, canPromoteAdmin = false }: { id: string; name: string; role: string; suspended: boolean; canPromoteAdmin?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState<Pending | null>(null);
  const [rolePickerOpen, setRolePickerOpen] = useState(false);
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
        <span className="rounded-full border border-line bg-card px-3 py-1.5 text-xs font-medium capitalize">{role}</span>
        <button type="button" className="btn-ghost !min-h-9 !px-3 text-xs" disabled={busy} onClick={() => setRolePickerOpen(true)}>Change role</button>
        <button className={`btn-ghost !min-h-9 !px-4 text-xs ${suspended ? '' : 'text-danger'}`} disabled={busy}
          onClick={() => setPending(suspended
            ? { title: 'Restore salon access?', text: `${name} can sign in again.`, confirm: 'Restore salon access', body: { suspended: false }, danger: false }
            : { title: 'Deactivate salon access?', text: `${name} will lose access to this salon. This does not suspend their global platform account. Any upcoming bookings they hold may need to be reassigned or resolved.`, confirm: 'Deactivate salon access', body: { suspended: true }, danger: true })}>
          {suspended ? 'Restore salon access' : 'Deactivate salon access'}
        </button>
      </div>
      <Dialog open={rolePickerOpen} onClose={() => setRolePickerOpen(false)} labelledBy={`role-picker-${id}`}>
        <div className="p-5 sm:p-6">
          <h3 id={`role-picker-${id}`} className="font-display text-xl font-semibold">Change role</h3>
          <p className="mt-1 text-sm text-muted">Choose the level of access for {name}. You will review the change before it is saved.</p>
          <div className="mt-4 grid gap-2">
            {ROLES.filter(candidate => candidate !== 'admin' || canPromoteAdmin).map(candidate => {
              const descriptions: Record<string, string> = {
                customer: 'Book services and manage personal appointments.',
                staff: 'Work as a stylist and manage assigned services, hours and appointments.',
                receptionist: 'Manage front-desk operations for assigned branches.',
                manager: 'Manage authorised branch operations and team activity.',
                admin: 'Manage salon-wide settings, users and access.'
              };
              return (
                <button key={candidate} type="button" onClick={() => {
                  setPending({
                    title: `Change role to ${candidate}?`,
                    danger: candidate === 'admin',
                    text: candidate === 'admin' ? `${name} will get full control of the whole system.`
                      : candidate === 'staff' ? `${name} becomes a stylist. Set their services and hours in Team.`
                      : descriptions[candidate],
                    confirm: 'Review role change',
                    body: { role: candidate }
                  });
                  setRolePickerOpen(false);
                }} className={`rounded-xl border p-3 text-left transition hover:border-brand hover:bg-brand/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${candidate === role ? 'border-brand bg-brand/5' : 'border-line'}`}>
                  <span className="flex items-center justify-between gap-2 text-sm font-semibold capitalize">{candidate}{candidate === role && <span className="text-xs font-normal text-brand">Current role</span>}</span>
                  <span className="mt-1 block text-xs leading-relaxed text-muted">{descriptions[candidate]}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex justify-end"><button type="button" className="btn-ghost" onClick={() => setRolePickerOpen(false)}>Cancel</button></div>
        </div>
      </Dialog>
      {error && <p role="alert" className="mt-2 max-w-xs text-xs text-danger">{error}</p>}
      <ConfirmDialog open={!!pending} title={pending?.title ?? ''} description={pending?.text} confirmLabel={pending?.confirm}
        danger={!!pending?.danger} busy={busy} onConfirm={run} onCancel={() => setPending(null)} />
    </div>
  );
}
