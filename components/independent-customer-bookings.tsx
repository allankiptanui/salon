'use client';

import { useState } from 'react';
import { CalendarClock, CircleCheck, Loader2, XCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/browser';
import { IndependentReviewCenter } from '@/components/independent-review-center';

type Booking={id:string;professional_name:string;professional_headline:string|null;service_name_snapshot:string;starts_at:string;ends_at:string;status:string;price_minor:number;currency_code:string;delivery_mode:string;location_label_snapshot:string|null;travel_fee_minor_snapshot:number;cancellation_reason:string|null};
const dateLabel=(value:string)=>new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'}).format(new Date(value));
const money=(minor:number,currency:string)=>new Intl.NumberFormat('en-KE',{style:'currency',currency,maximumFractionDigits:0}).format(minor/100);

export function IndependentCustomerBookings({initial}:{initial:Booking[]}){
  const [rows,setRows]=useState(initial);const [busy,setBusy]=useState('');const [error,setError]=useState('');const [notice,setNotice]=useState('');
  async function cancel(id:string){
    if(busy)return;
    if(!window.confirm('Cancel this booking? The professional will be notified through the booking record.'))return;
    setBusy(id);setError('');setNotice('');
    try {
      const db=createClient();
      const {error:rpcError}=await db.rpc('cancel_independent_booking',{p_appointment_id:id,p_reason:'Cancelled by customer'});
      if(rpcError){
        setError(rpcError.message.includes('booking_not_cancellable')
          ? 'This booking can no longer be cancelled online because the service has started.'
          : 'The booking could not be cancelled. Refresh and try again.');
        return;
      }
      setRows(current=>current.map(row=>row.id===id?{...row,status:'cancelled',cancellation_reason:'Cancelled by customer'}:row));
      setNotice('Booking cancelled successfully.');
    } catch {
      setError('The connection was interrupted. Check the booking status before trying again.');
    } finally {
      setBusy('');
    }
  }
  return <div>
    <IndependentReviewCenter />
    {error&&<p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
    {notice&&<p role="status" className="mb-4 rounded-xl border border-line bg-champagne/40 p-3 text-sm">{notice}</p>}
    {!rows.length?<div className="card py-12 text-center"><CalendarClock className="mx-auto text-muted"/><h2 className="mt-3 font-semibold">No independent bookings yet</h2><p className="mt-1 text-sm text-muted">Your bookings with independent professionals will appear here.</p><a className="btn mt-5 inline-flex" href="/marketplace">Explore professionals</a></div>:
      <ul className="space-y-3">{rows.map(row=><li key={row.id} className="card">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wide text-muted">{row.professional_name}</p><h2 className="mt-1 text-lg font-semibold">{row.service_name_snapshot}</h2><p className="mt-1 text-sm text-muted">{dateLabel(row.starts_at)} · {row.delivery_mode==='mobile'?'Mobile service':'Studio visit'}</p>{row.location_label_snapshot&&<p className="mt-1 text-xs text-muted">{row.location_label_snapshot}</p>}</div>
          <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${row.status==='confirmed'?'bg-success/10 text-success':row.status==='cancelled'?'bg-danger/10 text-danger':'bg-champagne text-brand'}`}>{row.status.replace('_',' ')}</span></div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"><p className="font-semibold">{money(row.price_minor+row.travel_fee_minor_snapshot,row.currency_code)}</p>
          {['pending','confirmed'].includes(row.status)&&<button type="button" onClick={()=>cancel(row.id)} disabled={busy===row.id} className="btn-ghost inline-flex items-center gap-2 text-danger">{busy===row.id?<Loader2 size={15} className="animate-spin"/>:<XCircle size={15}/>}Cancel booking</button>}
          {row.status==='completed'&&<span className="inline-flex items-center gap-1 text-xs text-muted"><CircleCheck size={14}/> Completed</span>}
        </div>
        {row.cancellation_reason&&row.status==='cancelled'&&<p className="mt-2 text-xs text-muted">Reason: {row.cancellation_reason}</p>}
      </li>)}</ul>}
  </div>;
}
