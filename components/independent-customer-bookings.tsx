'use client';

import { useEffect, useState } from 'react';
import { CalendarClock, CircleCheck, Loader2, MapPin, XCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/browser';
import { IndependentReviewCenter } from '@/components/independent-review-center';

type Booking={id:string;professional_profile_id:string;independent_service_id:string;professional_name:string;professional_headline:string|null;professional_timezone:string;service_name_snapshot:string;starts_at:string;ends_at:string;status:string;price_minor:number;currency_code:string;delivery_mode:string;location_label_snapshot:string|null;travel_fee_minor_snapshot:number;cancellation_reason:string|null;cancellation_notice_hours:number;reschedule_notice_hours:number};
type RescheduleRequest={id:string;appointment_id:string;status:string;proposed_starts_at:string;proposed_ends_at:string;expires_at:string};
type Event={event_type:string;from_status:string|null;to_status:string|null;reason:string|null;created_at:string};
type StudioLocation={label:string|null;region_name:string|null;address_visibility:'public'|'confirmed_booking_only'|'private';address:string|null;latitude:number|null;longitude:number|null};
type Detail={booking:{professional_name:string;professional_headline:string|null;service_name:string;starts_at:string;ends_at:string;status:string;duration_minutes:number;price_minor:number;currency_code:string;delivery_mode:string;location_label:string|null;studio_location:StudioLocation|null;travel_fee_minor:number;cancellation_reason:string|null;service_started_at:string|null;service_ended_at:string|null};events:Event[]};
type Destination={address_text:string;region_name:string;latitude:number;longitude:number;access_instructions:string|null};
const dateLabel=(value:string|null|undefined,timeZone='Africa/Nairobi')=>value?new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone}).format(new Date(value)):'—';
const todayInTimeZone=(timeZone:string)=>new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const money=(minor:number,currency:string)=>new Intl.NumberFormat('en-KE',{style:'currency',currency,maximumFractionDigits:0}).format(minor/100);

export function IndependentCustomerBookings({initial}:{initial:Booking[]}){
  const [rows,setRows]=useState(initial);const [busy,setBusy]=useState('');const [error,setError]=useState('');const [notice,setNotice]=useState('');
  const [details,setDetails]=useState<Record<string,Detail>>({});const [destinations,setDestinations]=useState<Record<string,Destination|null>>({});
  const [expanded,setExpanded]=useState<Record<string,boolean>>({});const [loadingDetail,setLoadingDetail]=useState('');
  const [rescheduleRequests,setRescheduleRequests]=useState<Record<string,RescheduleRequest>>({});
  const [rescheduleTarget,setRescheduleTarget]=useState<Booking|null>(null);const [rescheduleDate,setRescheduleDate]=useState('');
  const [rescheduleSlots,setRescheduleSlots]=useState<string[]>([]);const [selectedRescheduleSlot,setSelectedRescheduleSlot]=useState('');
  const [loadingSlots,setLoadingSlots]=useState(false);const [rescheduling,setRescheduling]=useState(false);
  useEffect(()=>{let active=true;const db=createClient();db.rpc('get_my_independent_booking_reschedule_requests').then(({data,error})=>{if(!active||error||!Array.isArray(data))return;const next:Record<string,RescheduleRequest>={};for(const item of data as RescheduleRequest[])next[item.appointment_id]=item;setRescheduleRequests(next);});return()=>{active=false;};},[]);

  async function loadDetails(row:Booking){
    if(expanded[row.id]){setExpanded(current=>({...current,[row.id]:false}));return;}
    setLoadingDetail(row.id);setError('');
    try{
      const db=createClient();
      const {data,error:detailError}=await db.rpc('get_my_independent_booking_detail',{p_appointment_id:row.id});
      if(detailError||!data)throw new Error('Booking details could not be loaded. Refresh and try again.');
      setDetails(current=>({...current,[row.id]:data as Detail}));
      if(row.delivery_mode==='mobile'&&['pending','confirmed','in_service'].includes(row.status)){
        const {data:destinationData,error:destinationError}=await db.rpc('get_independent_booking_destination',{p_appointment_id:row.id});
        if(destinationError)throw new Error('Your private mobile destination is not available for this booking.');
        const destination=Array.isArray(destinationData)?destinationData[0]??null:destinationData;
        setDestinations(current=>({...current,[row.id]:destination as Destination|null}));
      }
      setExpanded(current=>({...current,[row.id]:true}));
    }catch(e){setError(e instanceof Error?e.message:'Booking details could not be loaded.');}
    finally{setLoadingDetail('');}
  }

  async function cancel(id:string){
    if(busy)return;
    if(!window.confirm('Cancel this booking? The professional will be notified through the booking record.'))return;
    setBusy(id);setError('');setNotice('');
    try{
      const db=createClient();
      const {error:rpcError}=await db.rpc('cancel_independent_booking',{p_appointment_id:id,p_reason:'Cancelled by customer'});
      if(rpcError){
        setError(rpcError.message.includes('customer_cancellation_cutoff_passed')
          ?'The online cancellation deadline has passed. Please contact the professional about this booking.'
          :rpcError.message.includes('booking_not_cancellable')
            ?'This booking can no longer be cancelled online because the service has started.'
            :'The booking could not be cancelled. Refresh and try again.');
        return;
      }
      setRows(current=>current.map(row=>row.id===id?{...row,status:'cancelled',cancellation_reason:'Cancelled by customer'}:row));
      setDetails(current=>{const next={...current};delete next[id];return next;});
      setDestinations(current=>{const next={...current};delete next[id];return next;});
      setExpanded(current=>({...current,[id]:false}));
      setNotice('Booking cancelled successfully.');
    }catch{setError('The connection was interrupted. Check the booking status before trying again.');}
    finally{setBusy('');}
  }


  async function loadRescheduleSlots(){
    if(!rescheduleTarget||!rescheduleDate||loadingSlots)return;
    setLoadingSlots(true);setError('');setRescheduleSlots([]);setSelectedRescheduleSlot('');
    try{
      const db=createClient();
      const {data,error:slotError}=await db.rpc('get_independent_booking_slots',{
        p_professional_profile_id:rescheduleTarget.professional_profile_id,
        p_independent_service_id:rescheduleTarget.independent_service_id,
        p_date:rescheduleDate
      });
      if(slotError)throw new Error('Available times could not be loaded. Choose another date and try again.');
      const values=Array.isArray(data)?data.map((item:any)=>typeof item==='string'?item:item.slot).filter((item:any)=>typeof item==='string'):[];
      setRescheduleSlots(values);
      if(!values.length)setError('There are no available times on this date. Try another date.');
    }catch(e){setError(e instanceof Error?e.message:'Available times could not be loaded.');}
    finally{setLoadingSlots(false);}
  }

  async function submitReschedule(){
    if(!rescheduleTarget||!selectedRescheduleSlot||rescheduling)return;
    setRescheduling(true);setError('');setNotice('');
    try{
      const db=createClient();
      const {data,error:rpcError}=await db.rpc('request_independent_booking_reschedule',{
        p_appointment_id:rescheduleTarget.id,p_new_start:selectedRescheduleSlot,p_idempotency_key:crypto.randomUUID()
      });
      if(rpcError){
        const message=rpcError.message;
        setError(message.includes('customer_reschedule_cutoff_passed')
          ?'The rescheduling deadline has passed.'
          :message.includes('customer_reschedule_limit_reached')
            ?'This booking has already used its one customer self-service reschedule.'
            :message.includes('reschedule_slot_unavailable')
              ?'That time is no longer available. Check availability and choose another time.'
              :'The booking could not be rescheduled. Refresh and check its status before retrying.');
        return;
      }
      const result=data as {result?:string};
      setNotice(result?.result==='requested'
        ?'Your new time has been sent to the professional for approval. Your existing confirmed time remains booked until they accept.'
        :'Your pending booking time has been changed.');
      setRescheduleTarget(null);setRescheduleSlots([]);setSelectedRescheduleSlot('');
      window.location.reload();
    }catch{setError('The connection was interrupted. Check the booking before trying again.');}
    finally{setRescheduling(false);}
  }

  return <div>
    <IndependentReviewCenter />
    {error&&<p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
    {notice&&<p role="status" className="mb-4 rounded-xl border border-line bg-champagne/40 p-3 text-sm">{notice}</p>}
    {!rows.length?<div className="card py-12 text-center"><CalendarClock className="mx-auto text-muted"/><h2 className="mt-3 font-semibold">No independent bookings yet</h2><p className="mt-1 text-sm text-muted">Your bookings with independent professionals will appear here.</p><a className="btn mt-5 inline-flex" href="/marketplace">Explore professionals</a></div>:
      <ul className="space-y-3">{rows.map(row=><li key={row.id} className="card">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wide text-muted">{row.professional_name}</p><h2 className="mt-1 text-lg font-semibold">{row.service_name_snapshot}</h2><p className="mt-1 text-sm text-muted">{dateLabel(row.starts_at,row.professional_timezone)} · {row.delivery_mode==='mobile'?'Mobile service':'Studio visit'}</p>{row.location_label_snapshot&&<p className="mt-1 text-xs text-muted">{row.location_label_snapshot}</p>}</div>
          <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${row.status==='confirmed'?'bg-success/10 text-success':row.status==='cancelled'?'bg-danger/10 text-danger':'bg-champagne text-brand'}`}>{row.status.replace('_',' ')}</span></div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"><p className="font-semibold">{money(row.price_minor+row.travel_fee_minor_snapshot,row.currency_code)}</p><div className="flex flex-wrap gap-2">
          <button type="button" onClick={()=>loadDetails(row)} disabled={loadingDetail===row.id} className="btn-ghost">{loadingDetail===row.id?'Loading…':expanded[row.id]?'Hide details':'Booking details'}</button>
          {['pending','confirmed'].includes(row.status)&&Date.now()<=new Date(row.starts_at).getTime()-row.cancellation_notice_hours*3600000&&<button type="button" onClick={()=>cancel(row.id)} disabled={busy===row.id} className="btn-ghost inline-flex items-center gap-2 text-danger">{busy===row.id?<Loader2 size={15} className="animate-spin"/>:<XCircle size={15}/>}Cancel booking</button>}
          {['pending','confirmed'].includes(row.status)&&Date.now()>new Date(row.starts_at).getTime()-row.cancellation_notice_hours*3600000&&<span className="text-xs text-muted">Online cancellation closed · <a className="link" href={`/marketplace/professionals/${row.professional_profile_id}`}>contact professional</a></span>}
          {['pending','confirmed'].includes(row.status)&&Date.now()<=new Date(row.starts_at).getTime()-row.reschedule_notice_hours*3600000&&!rescheduleRequests[row.id]&&<button type="button" className="btn-ghost" onClick={()=>{setRescheduleTarget(row);setRescheduleDate(todayInTimeZone(row.professional_timezone||'Africa/Nairobi'));setRescheduleSlots([]);setSelectedRescheduleSlot('');setError('');}}>Change time</button>}
          {row.status==='completed'&&<span className="inline-flex items-center gap-1 text-xs text-muted"><CircleCheck size={14}/> Completed</span>}
        </div></div>
        {row.cancellation_reason&&row.status==='cancelled'&&<p className="mt-2 text-xs text-muted">Reason: {row.cancellation_reason}</p>}
        {rescheduleRequests[row.id]?.status&&<p className="mt-2 rounded-lg bg-champagne/30 p-2 text-xs text-muted">Reschedule request: {rescheduleRequests[row.id].status.replaceAll('_',' ')}{rescheduleRequests[row.id].status==='pending'?' · Your original confirmed time remains booked until approval.':''}</p>}
        {['pending','confirmed'].includes(row.status)&&<p className="mt-2 text-xs text-muted">Cancellation requires at least {row.cancellation_notice_hours} hours’ notice. Customer rescheduling requires at least {row.reschedule_notice_hours} hours’ notice and is limited to one request per booking.</p>}
        {rescheduleTarget?.id===row.id&&<section className="mt-4 rounded-xl border border-line p-3">
          <h3 className="font-semibold">Choose a new appointment time</h3>
          <p className="mt-1 text-xs text-muted">{row.status==='confirmed'?'The professional must approve your request. Your existing confirmed appointment remains booked until approval.':'Your pending booking will move once the new time is reserved.'}</p>
          <div className="mt-3 flex flex-wrap items-end gap-2"><label className="text-sm">New date<input className="field mt-1" type="date" min={todayInTimeZone(row.professional_timezone||'Africa/Nairobi')} value={rescheduleDate} onChange={event=>{setRescheduleDate(event.target.value);setRescheduleSlots([]);setSelectedRescheduleSlot('');}} /></label><button type="button" className="btn-ghost" disabled={!rescheduleDate||loadingSlots} onClick={loadRescheduleSlots}>{loadingSlots?'Checking…':'Check times'}</button></div>
          {rescheduleSlots.length>0&&<div className="mt-3 flex flex-wrap gap-2">{rescheduleSlots.map(value=><button type="button" key={value} onClick={()=>setSelectedRescheduleSlot(value)} className={`rounded-lg border px-3 py-2 text-sm ${selectedRescheduleSlot===value?'border-brand bg-champagne text-brand':'border-line'}`}>{new Intl.DateTimeFormat('en-KE',{hour:'numeric',minute:'2-digit',timeZone:row.professional_timezone||'Africa/Nairobi'}).format(new Date(value))}</button>)}</div>}
          <div className="mt-3 flex flex-wrap gap-2"><button type="button" className="btn" disabled={!selectedRescheduleSlot||rescheduling} onClick={submitReschedule}>{rescheduling?'Sending…':row.status==='confirmed'?'Request new time':'Change booking time'}</button><button type="button" className="btn-ghost" disabled={rescheduling} onClick={()=>{setRescheduleTarget(null);setRescheduleSlots([]);setSelectedRescheduleSlot('');}}>Keep current time</button></div>
        </section>}
        {expanded[row.id]&&details[row.id]&&<section className="mt-4 space-y-4 border-t border-line pt-4">
          <div><h3 className="font-semibold">Appointment details</h3><p className="mt-1 text-sm">{details[row.id].booking.professional_name} · {details[row.id].booking.duration_minutes} minutes</p><p className="text-sm text-muted">{dateLabel(details[row.id].booking.starts_at,row.professional_timezone)} – {dateLabel(details[row.id].booking.ends_at,row.professional_timezone)}</p>{details[row.id].booking.service_started_at&&<p className="text-xs text-muted">Service started: {dateLabel(details[row.id].booking.service_started_at,row.professional_timezone)}</p>}{details[row.id].booking.service_ended_at&&<p className="text-xs text-muted">Service ended: {dateLabel(details[row.id].booking.service_ended_at,row.professional_timezone)}</p>}</div>
          {row.delivery_mode==='mobile'&&destinations[row.id]&&<div className="rounded-xl border border-line p-3"><h3 className="flex items-center gap-2 font-semibold"><MapPin size={16}/>Your mobile service destination</h3><p className="mt-1 text-sm">{destinations[row.id]?.address_text}</p><p className="text-sm text-muted">{destinations[row.id]?.region_name}</p>{destinations[row.id]?.access_instructions&&<p className="mt-2 text-sm text-muted">Access instructions: {destinations[row.id]?.access_instructions}</p>}<a className="link mt-2 inline-block" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${destinations[row.id]?.latitude},${destinations[row.id]?.longitude}`}>Open destination in Google Maps</a></div>}
          {row.delivery_mode==='studio'&&details[row.id].booking.studio_location&&<div className="rounded-xl border border-line p-3"><h3 className="flex items-center gap-2 font-semibold"><MapPin size={16}/>Studio / meeting-point location</h3><p className="mt-1 text-sm">{details[row.id].booking.studio_location?.label??details[row.id].booking.location_label??'Professional location'}</p>{details[row.id].booking.studio_location?.region_name&&<p className="text-sm text-muted">{details[row.id].booking.studio_location?.region_name}</p>}{details[row.id].booking.studio_location?.address?<><p className="mt-2 text-sm">{details[row.id].booking.studio_location?.address}</p>{details[row.id].booking.studio_location?.latitude!==null&&details[row.id].booking.studio_location?.longitude!==null&&<a className="link mt-2 inline-block" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${details[row.id].booking.studio_location?.latitude},${details[row.id].booking.studio_location?.longitude}`}>Open studio in Google Maps</a>}</>:<p className="mt-2 text-xs text-muted">{details[row.id].booking.studio_location?.address_visibility==='confirmed_booking_only'&&row.status==='pending'?'The exact studio address will be shared after the professional confirms your booking.':details[row.id].booking.studio_location?.address_visibility==='private'?'The professional has chosen not to share an exact address in booking details.': 'The exact studio address is not available for this booking.'}</p>}</div>}
          <div><h3 className="font-semibold">Booking activity</h3>{details[row.id].events.length?<ol className="mt-2 space-y-2">{details[row.id].events.map((event,i)=><li key={`${event.event_type}-${event.created_at}-${i}`} className="text-sm"><span className="font-medium">{event.event_type.replaceAll('.',' · ').replaceAll('_',' ')}</span><span className="text-muted"> · {dateLabel(event.created_at,row.professional_timezone)}</span>{event.reason&&<p className="text-xs text-muted">{event.reason}</p>}</li>)}</ol>:<p className="mt-1 text-sm text-muted">No activity recorded yet.</p>}</div>
        </section>}
      </li>)}</ul>}
  </div>;
}
