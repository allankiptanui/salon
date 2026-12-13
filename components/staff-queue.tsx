'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type Stylist = { id: string; name: string; branchId: string; serviceIds: string[] };
type Entry = {
  id: string; branchId: string; branch: string; queueNumber: string; customerName: string; recipientName: string;
  phone: string; serviceId: string; service: string; age: number; price: number; currency: string;
  status: string; checkedInAt: string; position: number | null;
  offer: { staffName: string; startsAt: string; endsAt: string; expiresAt: string } | null;
};

function OfferForm({ entry, stylists }: { entry: Entry; stylists: Stylist[] }) {
  const router = useRouter();
  const [startsAt, setStartsAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [invitationUrl, setInvitationUrl] = useState('');
  const [notificationQueued, setNotificationQueued] = useState(false);
  const eligible = stylists.filter((stylist) => stylist.branchId === entry.branchId && stylist.serviceIds.includes(entry.serviceId));
  const [staffId, setStaffId] = useState(eligible[0]?.id ?? '');
  async function offer() {
    setBusy(true); setError(''); setInvitationUrl('');
    try {
      const response = await fetch('/api/v1/salon/queue/offer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ queueEntryId: entry.id, staffId, startsAt: new Date(startsAt).toISOString() })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(result.error?.message ?? 'Could not create appointment offer.'); return; }
      setInvitationUrl(result.data.invitationUrl);
      setNotificationQueued(Boolean(result.data.notificationQueued));
      router.refresh();
    } catch { setError('Network error. Please retry.'); }
    finally { setBusy(false); }
  }
  return <div className="rounded-xl border border-line p-3 space-y-2">
    <p className="text-sm font-medium">Offer an appointment</p>
    {!eligible.length ? <p className="text-xs text-muted">No active stylist at this branch is assigned to this service.</p> : <>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs">Qualified stylist<select className="field mt-1" value={staffId} onChange={(event)=>setStaffId(event.target.value)}>{eligible.map((stylist)=><option key={stylist.id} value={stylist.id}>{stylist.name}</option>)}</select></label>
        <label className="text-xs">Appointment time<input className="field mt-1" type="datetime-local" value={startsAt} onChange={(event)=>setStartsAt(event.target.value)} /></label>
      </div>
      <button type="button" className="btn-ghost btn-sm" disabled={busy || !staffId || !startsAt} onClick={offer}>{busy?'Preparing offer…':'Create 10-minute offer'}</button>
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      {invitationUrl && <div className="rounded-lg bg-surface p-3">
        <p className="text-xs font-medium">Secure customer invitation</p>
        <p className="mt-1 break-all text-xs text-muted">{invitationUrl}</p>
        <button type="button" className="btn-ghost btn-sm mt-2" onClick={async()=>{try{await navigator.clipboard.writeText(invitationUrl);}catch{setError('Copy was blocked by the browser. Select and copy the invitation link above.');}}}>Copy invitation link</button>
        <p className="mt-2 text-xs text-muted">{notificationQueued ? 'A consented notification has been queued. It will be sent when the configured notification dispatcher runs.' : 'No automatic notification was queued. Copy and share this invitation with the customer, or confirm their preferred contact channel and consent.'}</p>
      </div>}
    </>}
  </div>;
}

function ReissueInviteButton({ queueEntryId }: { queueEntryId: string }) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [url,setUrl]=useState('');
  async function reissue() {
    setBusy(true);setError('');setUrl('');
    try {
      const response=await fetch('/api/v1/salon/queue/offer/reissue',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({queueEntryId})
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok){setError(result.error?.message??'Could not reissue the invitation.');return;}
      setUrl(result.data.invitationUrl);
    } catch {setError('Network error. Please retry.');}
    finally {setBusy(false);}
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); }
    catch { setError('Copy was blocked by the browser. Select and copy the invitation link above.'); }
  }
  return <div className="mt-3 space-y-2">
    <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={reissue}>
      {busy?'Creating secure link…':'Reissue invitation link'}
    </button>
    {url&&<div className="space-y-2 rounded-lg border border-line p-2">
      <p className="break-all text-xs">{url}</p>
      <button type="button" className="btn-ghost btn-sm" onClick={copy}>Copy new invitation link</button>
      <p className="text-xs text-muted">The previous link is invalidated. The original slot expiry is unchanged; share this link with the customer promptly.</p>
    </div>}
    {error&&<p role="alert" className="text-xs text-danger">{error}</p>}
  </div>;
}

export function StaffQueue({ entries, stylists, role, page, pageCount, branchId }: { entries: Entry[]; stylists: Stylist[]; role: string; page: number; pageCount: number; branchId: string | null }) {
  const router = useRouter();
  useEffect(() => {
    const refresh = window.setInterval(() => router.refresh(), 15000);
    return () => window.clearInterval(refresh);
  }, [router]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  async function action(id: string, value: 'call'|'return_to_queue'|'left'|'cancel') {
    setBusy(id); setError('');
    try {
      const response = await fetch('/api/v1/salon/queue', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: value })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(result.error?.message ?? 'Queue action failed.'); return; }
      router.refresh();
    } catch { setError('Network error. Please retry.'); }
    finally { setBusy(''); }
  }
  return <section className="space-y-3">
    {error && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
    {!entries.length ? <div className="card text-sm text-muted">There are no active QR walk-ins in this branch.</div> : entries.map((entry) => (
      <article key={entry.id} className="card space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs text-muted">{entry.branch} · {entry.queueNumber}{entry.position!==null?` · Position ${entry.position}`:''}</p>
            <h2 className="mt-1 font-semibold">{entry.recipientName}</h2>
            <p className="text-sm text-muted">Booked by {entry.customerName} · {entry.phone}</p>
            <p className="text-sm text-muted">{entry.service}</p>
            <p className="text-xs text-muted">{entry.age} years · Checked in {new Date(entry.checkedInAt).toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit'})}</p>
          </div>
          <div className="text-right">
            <span className="rounded-full bg-surface px-3 py-1 text-xs font-medium">{entry.status.replaceAll('_',' ')}</span>
            <p className="mt-2 text-sm font-semibold">{entry.currency} {entry.price.toLocaleString()}</p>
          </div>
        </div>
        {entry.status === 'offered' && entry.offer && <div className="rounded-xl border border-line bg-surface p-3">
          <p className="text-sm font-medium">Appointment offer awaiting customer acceptance</p>
          <p className="mt-1 text-sm">{entry.offer.staffName} · {new Date(entry.offer.startsAt).toLocaleString('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'})}</p>
          <p className="mt-1 text-xs text-muted">Slot held until {new Date(entry.offer.expiresAt).toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Nairobi'})}. If the customer does not accept before expiry, the queue entry returns to waiting.</p>
          <ReissueInviteButton queueEntryId={entry.id}/>
        </div>}
        {["waiting","called"].includes(entry.status) && <OfferForm entry={entry} stylists={stylists} />} 
        <div className="flex flex-wrap gap-2">
          {entry.status === 'waiting' && <button className="btn" disabled={!!busy} onClick={() => action(entry.id,'call')}>{busy===entry.id?'Saving…':'Call customer'}</button>}
          {['called','offered'].includes(entry.status) && <button className="btn-ghost" disabled={!!busy} onClick={() => action(entry.id,'return_to_queue')}>Return to queue</button>}
          <button className="btn-ghost" disabled={!!busy} onClick={() => action(entry.id,'left')}>Mark left</button>
          <button className="btn-ghost" disabled={!!busy} onClick={() => action(entry.id,'cancel')}>Cancel</button>
        </div>
      </article>
    ))}
    {pageCount > 1 && <nav aria-label="Queue pages" className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
      <button type="button" className="btn-ghost" disabled={page<=1} onClick={()=>router.push("/app/"+role+"/queue?"+(branchId?"branch="+encodeURIComponent(branchId)+"&":"")+"page="+(page-1))}>Previous</button>
      <p className="text-xs text-muted">Page {page} of {pageCount}</p>
      <button type="button" className="btn-ghost" disabled={page>=pageCount} onClick={()=>router.push("/app/"+role+"/queue?"+(branchId?"branch="+encodeURIComponent(branchId)+"&":"")+"page="+(page+1))}>Next</button>
    </nav>}
  </section>;
}
