'use client';

import { useState } from 'react';
import { Check, Loader2, Play, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/browser';

type Booking={id:string;professional_profile_id:string;professional_name:string;service_name_snapshot:string;starts_at:string;ends_at:string;status:string;price_minor:number;currency_code:string;delivery_mode:string;location_label_snapshot:string|null;travel_fee_minor_snapshot:number;customer:{full_name:string|null}};
const when=(value:string)=>new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'}).format(new Date(value));
const money=(n:number,c:string)=>new Intl.NumberFormat('en-KE',{style:'currency',currency:c,maximumFractionDigits:0}).format(n/100);

export function IndependentProviderBookings({initial}:{initial:Booking[]}){
  const [rows,setRows]=useState(initial);const [busy,setBusy]=useState('');const [error,setError]=useState('');const [notice,setNotice]=useState('');
  async function act(row:Booking,action:'accept'|'decline'|'in_service'|'completed'){
    if(busy)return;
    const reason=action==='decline'?'Declined by provider':null;
    if(action==='decline'&&!window.confirm('Decline this booking?'))return;
    if(action==='accept'&&!window.confirm('Accept this booking?'))return;
    setBusy(row.id);setError('');setNotice('');
    try {
      const db=createClient();
      const result=action==='accept'||action==='decline'
        ? await db.rpc('respond_independent_booking',{p_appointment_id:row.id,p_decision:action,p_reason:reason})
        : await db.rpc('advance_independent_booking',{p_appointment_id:row.id,p_next_status:action,p_reason:null});
      if(result.error) {
        setError(result.error.message.includes('appointment_not_started')
          ? 'The appointment cannot be started before its scheduled time.'
          : 'The booking action failed. Refresh and try again.');
        return;
      }
      setRows(current=>current.map(x=>x.id===row.id?{...x,status:action==='accept'?'confirmed':action==='decline'?'cancelled':action}:x));
      setNotice('Booking updated.');
    } catch {
      setError('The connection was interrupted. Check the booking status before trying again.');
    } finally {
      setBusy('');
    }
  }
  return <div>
    {error&&<p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
    {notice&&<p role="status" className="mb-4 rounded-xl bg-champagne/40 p-3 text-sm">{notice}</p>}
    {!rows.length?<div className="card py-12 text-center"><h2 className="font-semibold">No bookings to display</h2><p className="mt-1 text-sm text-muted">New independent bookings will appear here.</p></div>:
    <ul className="space-y-3">{rows.map(row=><li key={row.id} className="card">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wide text-muted">{row.customer?.full_name??'Customer'}</p><h2 className="mt-1 text-lg font-semibold">{row.service_name_snapshot}</h2><p className="mt-1 text-sm text-muted">{when(row.starts_at)} · {row.delivery_mode==='mobile'?'Mobile':'Studio'}</p>{row.location_label_snapshot&&<p className="text-xs text-muted">{row.location_label_snapshot}</p>}</div><span className="rounded-full bg-champagne px-3 py-1 text-xs capitalize text-brand">{row.status.replace('_',' ')}</span></div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"><p className="font-semibold">{money(row.price_minor+row.travel_fee_minor_snapshot,row.currency_code)}</p><div className="flex flex-wrap gap-2">
        {row.status==='pending'&&<><button disabled={busy===row.id} onClick={()=>act(row,'accept')} className="btn-ghost inline-flex items-center gap-1"><Check size={14}/>Accept</button><button disabled={busy===row.id} onClick={()=>act(row,'decline')} className="btn-ghost inline-flex items-center gap-1 text-danger"><X size={14}/>Decline</button></>}
        {row.status==='confirmed'&&<button disabled={busy===row.id} onClick={()=>act(row,'in_service')} className="btn inline-flex items-center gap-1"><Play size={14}/>Start service</button>}
        {row.status==='in_service'&&<button disabled={busy===row.id} onClick={()=>act(row,'completed')} className="btn inline-flex items-center gap-1"><Check size={14}/>Complete</button>}
        {busy===row.id&&<Loader2 size={16} className="animate-spin"/>}
      </div></div>
    </li>)}</ul>}
  </div>;
}
