'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmDialog } from '@/components/ui/dialog';
import type { SalonSettings } from '@/lib/settings';

export function SettingsForm({ s, authority = 'admin' }: { s: SalonSettings; authority?: 'owner' | 'admin' }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMsg(null);
    const f = new FormData(e.currentTarget);
    const r = await fetch('/api/v1/admin/settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        salon_name: f.get('salon_name'), salon_phone: f.get('salon_phone'), salon_address: f.get('salon_address'), opening_hours: f.get('opening_hours'),
        lead_minutes: Number(f.get('lead_minutes')), cancel_hours: Number(f.get('cancel_hours')),
        deposit_percent: Number(f.get('deposit_percent')), payment_hold_minutes: Number(f.get('payment_hold_minutes')),
        manager_refund_limit: Number(f.get('manager_refund_limit')),
        policy_reason: String(f.get('policy_reason') ?? '')
      })
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: j.data?.pendingApproval ? 'Payment policy change submitted for owner approval. Other settings were saved.' : 'Saved. New rules apply immediately.' } : { ok: false, text: j.error?.message ?? 'Could not save.' });
    if (r.ok) router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="card grid gap-4 sm:grid-cols-2">
      <div><label className="label" htmlFor="salon_name">Salon name</label><input id="salon_name" name="salon_name" className="field" defaultValue={s.salonName} required maxLength={120} /></div>
      <div><label className="label" htmlFor="salon_phone">Phone</label><input id="salon_phone" name="salon_phone" className="field" defaultValue={s.phone} maxLength={120} /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor="salon_address">Address</label><input id="salon_address" name="salon_address" className="field" defaultValue={s.address} maxLength={120} /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor="opening_hours">Opening hours (shown on the website)</label><input id="opening_hours" name="opening_hours" className="field" defaultValue={s.openingHours} maxLength={200} placeholder="e.g. Mon to Sat 8:00 to 19:00, Sun closed" /></div>
      <div><label className="label" htmlFor="lead_minutes">Minimum notice to book (minutes)</label><input id="lead_minutes" name="lead_minutes" type="number" min={0} max={1440} className="field" defaultValue={s.leadMinutes} required /></div>
      <div><label className="label" htmlFor="cancel_hours">Customers can cancel up to (hours before)</label><input id="cancel_hours" name="cancel_hours" type="number" min={0} max={72} className="field" defaultValue={s.cancelHours} required /></div>
      <div><label className="label" htmlFor="deposit_percent">Booking deposit (%)</label><input id="deposit_percent" name="deposit_percent" type="number" min={1} max={100} className="field" defaultValue={s.depositPercent} required /></div>
      <div><label className="label" htmlFor="payment_hold_minutes">Unpaid booking hold (minutes)</label><input id="payment_hold_minutes" name="payment_hold_minutes" type="number" min={1} max={60} className="field" defaultValue={s.paymentHoldMinutes} required /></div>
      <div><label className="label" htmlFor="manager_refund_limit">Manager refund limit (KES per payment)</label><input id="manager_refund_limit" name="manager_refund_limit" type="number" min={0} max={1000000} className="field" defaultValue={s.managerRefundLimit} required /><p className="mt-1 text-xs text-muted">Set to 0 to require admin approval for every manager refund.</p></div>
      {authority === 'admin' && <div className="sm:col-span-2"><label className="label" htmlFor="policy_reason">Reason for payment policy changes (required if deposit or hold changes)</label><textarea id="policy_reason" name="policy_reason" className="field !min-h-20 py-2" maxLength={1000} placeholder="Explain why this policy change is needed." /></div>}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm sm:col-span-2 ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</p>}
      <p className="text-xs text-muted sm:col-span-2">Payment policy changes made by an admin are submitted for owner approval. Owner changes take effect immediately.</p>
      <div className="sm:col-span-2"><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div>
    </form>
  );
}

export function BroadcastForm() {
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | { audience: string; title: string; body: string }>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setMsg(null);
    const f = new FormData(e.currentTarget);
    setConfirm({ audience: String(f.get('audience')), title: String(f.get('title')), body: String(f.get('body') ?? '') });
  }
  async function send(form: HTMLFormElement | null) {
    if (!confirm) return;
    setBusy(true);
    const r = await fetch('/api/v1/admin/broadcast', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(confirm) });
    const j = await r.json().catch(() => ({}));
    setBusy(false); setConfirm(null);
    setMsg(r.ok ? { ok: true, text: `Sent to ${j.data?.recipients ?? 0} people.` } : { ok: false, text: j.error?.message ?? 'Could not send.' });
    if (r.ok) form?.reset();
  }

  return (
    <form onSubmit={onSubmit} className="card grid gap-4" id="broadcast">
      <div><label className="label" htmlFor="audience">Send to</label>
        <select id="audience" name="audience" className="field max-w-xs" defaultValue="customers">
          <option value="customers">All customers</option><option value="staff">All stylists</option><option value="managers">Managers and admins</option><option value="all">Everyone</option>
        </select></div>
      <div><label className="label" htmlFor="title">Title</label><input id="title" name="title" className="field" required maxLength={80} /></div>
      <div><label className="label" htmlFor="body">Message (optional)</label><textarea id="body" name="body" className="field !min-h-20 py-2" maxLength={500} /></div>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</p>}
      <div><button className="btn" disabled={busy}>Review and send</button></div>
      <ConfirmDialog open={!!confirm} title="Send this notification?" confirmLabel="Send now" cancelLabel="Edit" busy={busy}
        onConfirm={() => send(document.getElementById('broadcast') as HTMLFormElement | null)} onCancel={() => setConfirm(null)}>
        <p className="mt-3 text-sm"><strong>{confirm?.title}</strong></p>
        {confirm?.body && <p className="text-sm text-muted">{confirm.body}</p>}
        <p className="mt-2 text-xs text-muted">Audience: {confirm?.audience}. It cannot be recalled.</p>
      </ConfirmDialog>
    </form>
  );
}
