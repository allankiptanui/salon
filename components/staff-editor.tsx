'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { WEEKDAYS } from '@/lib/salon/staff';
import { ImageField } from '@/components/media/image-field';
import { useToast } from '@/components/ui/toast';

type Hour = { weekday: number; start: string; end: string };
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export function StaffEditor({ id, name, email, active, services, selected, hours, bio, photoUrl }: {
  id: string; name: string; email: string | null; active: boolean; bio: string; photoUrl: string | null;
  services: { id: string; name: string }[]; selected: string[]; hours: Hour[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [bioText, setBioText] = useState(bio);
  const [isActive, setActive] = useState(active);
  const [svc, setSvc] = useState(new Set(selected));
  const [week, setWeek] = useState<Record<number, Hour | null>>(
    Object.fromEntries(ORDER.map((d) => [d, hours.find((h) => h.weekday === d) ?? null]))
  );
  const [busy, setBusy] = useState(false);
  const [serviceChangeReason, setServiceChangeReason] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function saveBio() {
    const r = await fetch(`/api/v1/salon/manage/staff/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bio: bioText }) });
    if (r.ok) { toast('Introduction saved.'); router.refresh(); } else toast('Could not save the introduction.', 'error');
  }

  async function save() {
    setBusy(true); setMsg(null);
    const serviceChanged = [...svc].sort().join(',') !== [...selected].sort().join(',');
    if (serviceChanged && serviceChangeReason.trim().length < 8) { setBusy(false); setMsg({ ok: false, text: 'Explain why the service permissions are changing (at least 8 characters).' }); return; }
    const body = { active: isActive, serviceIds: [...svc], hours: ORDER.map((d) => week[d]).filter(Boolean), serviceChangeReason };
    const r = await fetch(`/api/v1/salon/manage/staff/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: 'Saved.' } : { ok: false, text: j.error?.message ?? 'Could not save.' });
    if (r.ok) router.refresh();
  }

  return (
    <section className="card space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="font-medium">{name}</p><p className="text-xs text-muted">{email}</p></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isActive} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--brand))]" /> Takes bookings</label>
      </div>

      <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
        <ImageField target="staff" id={id} url={photoUrl} label={name} round />
        <div>
          <label className="label" htmlFor={`bio-${id}`}>Short introduction (shown on the website, optional)</label>
          <textarea id={`bio-${id}`} className="field !min-h-20" maxLength={240} value={bioText} onChange={(e) => setBioText(e.target.value)} />
          <button type="button" className="btn-ghost btn-sm mt-2" onClick={saveBio}>Save introduction</button>
        </div>
      </div>

      <div>
        <p className="label">Services offered</p>
        <div className="flex flex-wrap gap-2">
          {services.map((s) => (
            <label key={s.id} className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm ${svc.has(s.id) ? 'border-brand bg-brand/10' : 'border-fg/20'}`}>
              <input type="checkbox" className="sr-only" checked={svc.has(s.id)}
                onChange={(e) => setSvc((p) => { const n = new Set(p); e.target.checked ? n.add(s.id) : n.delete(s.id); return n; })} />
              {s.name}
            </label>
          ))}
        </div>
      </div>

      {([...svc].sort().join(',') !== [...selected].sort().join(',')) && <div><label className="label" htmlFor={`service-reason-${id}`}>Reason for service changes (required)</label><textarea id={`service-reason-${id}`} className="field !min-h-16" maxLength={200} value={serviceChangeReason} onChange={(e)=>setServiceChangeReason(e.target.value)} placeholder="e.g. Completed advanced fade training" /></div>}

      <div>
        <p className="label">Weekly hours (Nairobi time)</p>
        <ul className="divide-y divide-fg/10">
          {ORDER.map((d) => {
            const h = week[d];
            return (
              <li key={d} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <label className="flex w-36 items-center gap-2"><input type="checkbox" checked={!!h} className="h-4 w-4 accent-[rgb(var(--brand))]"
                  onChange={(e) => setWeek((w) => ({ ...w, [d]: e.target.checked ? { weekday: d, start: '09:00', end: '18:00' } : null }))} /> {WEEKDAYS[d]}</label>
                {h ? (
                  <>
                    <input type="time" aria-label={`${WEEKDAYS[d]} start`} className="field !min-h-9 !w-auto" value={h.start} onChange={(e) => setWeek((w) => ({ ...w, [d]: { ...h, start: e.target.value } }))} />
                    <span className="text-muted">to</span>
                    <input type="time" aria-label={`${WEEKDAYS[d]} end`} className="field !min-h-9 !w-auto" value={h.end} onChange={(e) => setWeek((w) => ({ ...w, [d]: { ...h, end: e.target.value } }))} />
                  </>
                ) : <span className="text-muted">Off</span>}
              </li>
            );
          })}
        </ul>
      </div>

      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</p>}
      <button className="btn !min-h-9 !px-5" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      <p className="text-xs text-muted">Existing bookings are not moved or cancelled when hours change.</p>
    </section>
  );
}
