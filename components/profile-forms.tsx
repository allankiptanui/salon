'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';

export function ProfileForm({ fullName, phone, email }: { fullName: string; phone: string; email: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMsg(null);
    const f = new FormData(e.currentTarget);
    const r = await fetch('/api/v1/me', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: f.get('fullName'), phone: f.get('phone') })
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: 'Saved.' } : { ok: false, text: j.error?.message ?? 'Could not save.' });
    if (r.ok) router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-4">
      <div><label className="label" htmlFor="email">Email</label><input id="email" className="field" value={email} disabled readOnly /></div>
      <div><label className="label" htmlFor="fullName">Full name</label><input id="fullName" name="fullName" className="field" defaultValue={fullName} required maxLength={80} /></div>
      <div><label className="label" htmlFor="phone">Phone</label><input id="phone" name="phone" type="tel" className="field" defaultValue={phone} placeholder="0712 345 678" /></div>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</p>}
      <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
    </form>
  );
}

export function PasswordForm({ title = 'Change password' }: { title?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setMsg(null);
    const form = e.currentTarget;
    const f = new FormData(form);
    const p1 = String(f.get('password') ?? ''), p2 = String(f.get('confirm') ?? '');
    if (p1.length < 8) return setMsg({ ok: false, text: 'Use at least 8 characters.' });
    if (p1 !== p2) return setMsg({ ok: false, text: 'Passwords do not match.' });
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password: p1 });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    form.reset(); setMsg({ ok: true, text: 'Password updated.' });
    if (title !== 'Change password') { router.replace('/app'); router.refresh(); }
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-4">
      <h2 className="font-semibold">{title}</h2>
      <div><label className="label" htmlFor="password">New password</label><input id="password" name="password" type="password" className="field" autoComplete="new-password" required minLength={8} /></div>
      <div><label className="label" htmlFor="confirm">Confirm</label><input id="confirm" name="confirm" type="password" className="field" autoComplete="new-password" required minLength={8} /></div>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</p>}
      <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Update password'}</button>
    </form>
  );
}
