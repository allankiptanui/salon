'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2, MapPin, Play, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/browser';

type Booking={id:string;professional_profile_id:string;professional_name:string;service_name_snapshot:string;starts_at:string;ends_at:string;status:string;price_minor:number;currency_code:string;delivery_mode:string;location_label_snapshot:string|null;travel_fee_minor_snapshot:number;customer:{full_name:string|null}};
type Event={id:string;event_type:string;from_status:string|null;to_status:string|null;reason:string|null;created_at:string;actor_name:string|null};
type Detail={booking:{customer:{full_name:string|null;phone:string|null;email:string|null};notes:string|null};events:Event[]};
type Destination={address_text:string;region_name:string;latitude:number;longitude:number;access_instructions:string|null};
type RescheduleRequest={id:string;appointment_id:string;customer_name:string;service_name:string;old_starts_at:string;proposed_starts_at:string;proposed_ends_at:string;reason:string|null;expires_at:string};
function localDateTimeToUtc(value:string,timeZone:string){
  const [date,time]=value.split('T');const [year,month,day]=date.split('-').map(Number);const [hour,minute]=time.split(':').map(Number);
  const target=Date.UTC(year,month-1,day,hour,minute);let instant=target;
  const formatter=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  for(let i=0;i<5;i++){const parts=Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part=>[part.type,part.value]));const represented=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute),Number(parts.second));const delta=target-represented;instant+=delta;if(delta===0)break;}
  const check=Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part=>[part.type,part.value]));
  if(Number(check.year)!==year||Number(check.month)!==month||Number(check.day)!==day||Number(check.hour)!==hour||Number(check.minute)!==minute)throw new Error('That local time is invalid in the professional timezone.');
  return new Date(instant).toISOString();
}
const when=(value:string,timeZone:string)=>new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone}).format(new Date(value));
const money=(n:number,c:string)=>new Intl.NumberFormat('en-KE',{style:'currency',currency:c,maximumFractionDigits:0}).format(n/100);

export function IndependentProviderBookings({accountId,initial,canManage,timezone}:{accountId:string;initial:Booking[];canManage:boolean;timezone:string}){
  const [rows,setRows]=useState(initial);
  const [details,setDetails]=useState<Record<string,Detail>>({});
  const [destinations,setDestinations]=useState<Record<string,Destination|null>>({});
  const [expanded,setExpanded]=useState<Record<string,boolean>>({});
  const [busy,setBusy]=useState('');
  const [loadingDetail,setLoadingDetail]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [reasonTarget,setReasonTarget]=useState<{booking:Booking;action:'decline'|'cancel'|'no_show'}|null>(null);
  const [reasonDraft,setReasonDraft]=useState('');
  const [rescheduleRequests,setRescheduleRequests]=useState<RescheduleRequest[]>([]);
  const [rescheduleTarget,setRescheduleTarget]=useState<Booking|null>(null);const [rescheduleStart,setRescheduleStart]=useState('');const [rescheduleReason,setRescheduleReason]=useState('');
  const [rescheduleDecision,setRescheduleDecision]=useState<RescheduleRequest|null>(null);const [rescheduleDecisionReason,setRescheduleDecisionReason]=useState('');
  useEffect(()=>{if(!canManage)return;let active=true;const db=createClient();db.rpc('get_independent_provider_reschedule_requests',{p_provider_account_id:accountId}).then(({data,error})=>{if(!active||error||!Array.isArray(data))return;setRescheduleRequests(data as RescheduleRequest[]);});return()=>{active=false;};},[accountId,canManage]);

  async function loadDetails(row:Booking){
    if(expanded[row.id]){setExpanded(current=>({...current,[row.id]:false}));return;}
    setLoadingDetail(row.id);setError('');
    try{
      const db=createClient();
      const {data,error:detailError}=await db.rpc('get_independent_provider_booking_detail',{
        p_provider_account_id:accountId,p_appointment_id:row.id
      });
      if(detailError||!data)throw new Error('Booking details could not be loaded. Refresh and confirm your provider access.');
      setDetails(current=>({...current,[row.id]:data as Detail}));
      if(row.delivery_mode==='mobile'&&['confirmed','in_service'].includes(row.status)){
        const {data:destinationData,error:destinationError}=await db.rpc('get_independent_booking_destination',{p_appointment_id:row.id});
        if(destinationError)throw new Error('The private mobile destination is not currently available for this booking.');
        const destination=Array.isArray(destinationData)?destinationData[0]??null:destinationData;
        setDestinations(current=>({...current,[row.id]:destination as Destination|null}));
      }
      setExpanded(current=>({...current,[row.id]:true}));
    }catch(e){
      setError(e instanceof Error?e.message:'Booking details could not be loaded. Try again.');
    }finally{setLoadingDetail('');}
  }

  async function act(row:Booking,action:'accept'|'decline'|'in_service'|'completed'|'cancel'|'no_show',reason?:string){
    if(busy)return;
    if(action==='accept'&&!window.confirm('Accept this booking?'))return;
    setBusy(row.id);setError('');setNotice('');
    try{
      const db=createClient();
      const result=action==='accept'||action==='decline'
        ?await db.rpc('respond_independent_booking',{p_appointment_id:row.id,p_decision:action,p_reason:reason??null})
        :await db.rpc('advance_independent_booking',{p_appointment_id:row.id,p_next_status:action,p_reason:reason??null});
      if(result.error){
        const message=result.error.message;
        setError(message.includes('appointment_not_started')
          ?'The appointment cannot be started before its scheduled time.'
          :message.includes('appointment_window_not_finished')
            ?'A no-show can only be recorded after the scheduled appointment end time.'
            :message.includes('cancellation_reason_required')||message.includes('decline_reason_required')
              ?'Enter a reason of at least five characters.'
              :'The booking action failed. Refresh and check the current status before retrying.');
        return;
      }
      const nextStatus=action==='accept'?'confirmed':action==='decline'||action==='cancel'?'cancelled':action;
      setRows(current=>current.map(x=>x.id===row.id?{...x,status:nextStatus}:x));
      setDetails(current=>{const next={...current};delete next[row.id];return next;});
      setDestinations(current=>{const next={...current};delete next[row.id];return next;});
      setExpanded(current=>({...current,[row.id]:false}));
      setNotice(action==='no_show'?'Appointment marked as a no-show.':action==='cancel'||action==='decline'?'Booking cancelled and the reason recorded.':'Booking updated and recorded in its event history.');
      setReasonTarget(null);setReasonDraft('');
    }catch{
      setError('The connection was interrupted. Check the booking status before trying again.');
    }finally{setBusy('');}
  }


  async function respondToReschedule(request:RescheduleRequest,decision:'accept'|'decline',reason?:string){
    if(busy)return;
    setBusy(request.appointment_id);setError('');setNotice('');
    try{
      const db=createClient();
      const {data,error:rpcError}=await db.rpc('respond_independent_booking_reschedule',{
        p_request_id:request.id,p_decision:decision,p_reason:reason??null
      });
      if(rpcError){setError(rpcError.message.includes('reschedule_decline_reason_required')?'Enter a decline reason of at least five characters.':'The reschedule decision could not be saved. Refresh and try again.');return;}
      const outcome=String(data);
      setNotice(outcome==='accepted'?'The new appointment time is confirmed and a customer notification has been queued.':outcome==='declined'?'The request was declined. The original confirmed appointment remains unchanged.':outcome==='unavailable'?'That proposed time is no longer available. The original appointment remains unchanged.':'This reschedule request has expired or is no longer valid.');
      setRescheduleRequests(current=>current.filter(item=>item.id!==request.id));
      setRescheduleDecision(null);setRescheduleDecisionReason('');
      if(outcome==='accepted')setRows(current=>current.map(row=>row.id===request.appointment_id?{...row,starts_at:request.proposed_starts_at,ends_at:request.proposed_ends_at}:row));
    }catch{setError('The connection was interrupted. Check the booking and request status before retrying.');}
    finally{setBusy('');}
  }

  async function submitProviderReschedule(row:Booking){
    if(busy||!rescheduleStart||rescheduleReason.trim().length<5)return;
    setBusy(row.id);setError('');setNotice('');
    try{
      const newStart=localDateTimeToUtc(rescheduleStart,timezone);
      const db=createClient();
      const {error:rpcError}=await db.rpc('provider_reschedule_independent_booking',{
        p_appointment_id:row.id,p_new_start:newStart,p_reason:rescheduleReason.trim(),p_idempotency_key:crypto.randomUUID()
      });
      if(rpcError){
        const message=rpcError.message;
        setError(message.includes('reschedule_slot_unavailable')?'That time is no longer available. Choose another available time.':message.includes('reschedule_reason_required')?'Enter a reason of at least five characters.':'The appointment could not be moved. Refresh and check its current status.');
        return;
      }
      setNotice('The appointment time was changed. A customer notification has been queued.');
      setRescheduleTarget(null);setRescheduleStart('');setRescheduleReason('');
      setRows(current=>current.map(item=>item.id===row.id?{...item,starts_at:newStart,ends_at:new Date(new Date(newStart).getTime()+(new Date(row.ends_at).getTime()-new Date(row.starts_at).getTime())).toISOString()}:item));
    }catch(e){setError(e instanceof Error?e.message:'The new time could not be converted in the professional timezone.');}
    finally{setBusy('');}
  }

  return <div>
    {error&&<p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
    {notice&&<p role="status" className="mb-4 rounded-xl bg-champagne/40 p-3 text-sm">{notice}</p>}
    {canManage&&rescheduleRequests.length>0&&<section className="mb-5 rounded-xl border border-brand/25 bg-champagne/20 p-4">
      <h2 className="font-semibold">Customer reschedule requests</h2>
      <p className="mt-1 text-xs text-muted">The original confirmed appointment remains booked until you accept a request. Requests expire after 24 hours.</p>
      <ul className="mt-3 space-y-3">{rescheduleRequests.map(request=><li key={request.id} className="rounded-lg border border-line bg-surface p-3">
        <p className="text-sm font-semibold">{request.customer_name} · {request.service_name}</p>
        <p className="mt-1 text-xs text-muted">Current: {when(request.old_starts_at,timezone)}</p>
        <p className="text-sm">Requested: {when(request.proposed_starts_at,timezone)} – {when(request.proposed_ends_at,timezone)}</p>
        <p className="mt-1 text-xs text-muted">Expires: {when(request.expires_at,timezone)}</p>
        {rescheduleDecision?.id===request.id?<form className="mt-3 space-y-2" onSubmit={event=>{event.preventDefault();if(rescheduleDecisionReason.trim().length<5){setError('Enter a reason of at least five characters.');return;}void respondToReschedule(request,'decline',rescheduleDecisionReason.trim());}}>
          <label className="block text-sm" htmlFor={'reschedule-decline-'+request.id}>Reason for declining</label>
          <textarea id={'reschedule-decline-'+request.id} className="field w-full" rows={2} minLength={5} maxLength={500} value={rescheduleDecisionReason} onChange={event=>setRescheduleDecisionReason(event.target.value)}/>
          <div className="flex gap-2"><button className="btn" type="submit" disabled={busy===request.appointment_id||rescheduleDecisionReason.trim().length<5}>Confirm decline</button><button className="btn-ghost" type="button" onClick={()=>setRescheduleDecision(null)}>Keep request</button></div>
        </form>:<div className="mt-3 flex flex-wrap gap-2"><button type="button" className="btn" disabled={busy===request.appointment_id} onClick={()=>void respondToReschedule(request,'accept')}>Accept new time</button><button type="button" className="btn-ghost text-danger" disabled={busy===request.appointment_id} onClick={()=>{setRescheduleDecision(request);setRescheduleDecisionReason('');}}>Decline request</button></div>}
      </li>)}</ul>
    </section>}
    {!rows.length?<div className="card py-12 text-center"><h2 className="font-semibold">No bookings to display</h2><p className="mt-1 text-sm text-muted">New independent bookings will appear here.</p></div>:
    <ul className="space-y-3">{rows.map(row=><li key={row.id} className="card">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wide text-muted">{row.customer?.full_name??'Customer'}</p><h2 className="mt-1 text-lg font-semibold">{row.service_name_snapshot}</h2><p className="mt-1 text-sm text-muted">{when(row.starts_at,timezone)} · {row.delivery_mode==='mobile'?'Mobile':'Studio'}</p>{row.location_label_snapshot&&<p className="text-xs text-muted">{row.location_label_snapshot}</p>}</div><span className="rounded-full bg-champagne px-3 py-1 text-xs capitalize text-brand">{row.status.replace('_',' ')}</span></div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"><p className="font-semibold">{money(row.price_minor+row.travel_fee_minor_snapshot,row.currency_code)}</p><div className="flex flex-wrap gap-2">
        <button type="button" disabled={loadingDetail===row.id} onClick={()=>loadDetails(row)} className="btn-ghost">{loadingDetail===row.id?'Loading…':expanded[row.id]?'Hide details':'Booking details'}</button>
        {canManage&&row.status==='pending'&&<><button type="button" disabled={busy===row.id} onClick={()=>act(row,'accept')} className="btn-ghost inline-flex items-center gap-1"><Check size={14}/>Accept</button><button type="button" disabled={busy===row.id} onClick={()=>{setReasonTarget({booking:row,action:'decline'});setReasonDraft('');}} className="btn-ghost inline-flex items-center gap-1 text-danger"><X size={14}/>Decline</button></>}
        {canManage&&row.status==='confirmed'&&<><button type="button" disabled={busy===row.id} onClick={()=>act(row,'in_service')} className="btn inline-flex items-center gap-1"><Play size={14}/>Start service</button><button type="button" disabled={busy===row.id} onClick={()=>{setReasonTarget({booking:row,action:'no_show'});setReasonDraft('');}} className="btn-ghost inline-flex items-center gap-1 text-danger">Mark no-show</button></>}
        {canManage&&['pending','confirmed'].includes(row.status)&&<button type="button" disabled={busy===row.id} onClick={()=>{setReasonTarget({booking:row,action:'cancel'});setReasonDraft('');}} className="btn-ghost inline-flex items-center gap-1 text-danger">Cancel booking</button>}
        {canManage&&row.status==='confirmed'&&<button type="button" disabled={busy===row.id} className="btn-ghost" onClick={()=>{setRescheduleTarget(row);setRescheduleStart('');setRescheduleReason('');}}>Change appointment time</button>}
        {canManage&&row.status==='in_service'&&<button type="button" disabled={busy===row.id} onClick={()=>act(row,'completed')} className="btn inline-flex items-center gap-1"><Check size={14}/>Complete</button>}
        {busy===row.id&&<Loader2 size={16} className="animate-spin"/>}
      </div></div>
      {rescheduleTarget?.id===row.id&&<form className="mt-4 space-y-3 rounded-xl border border-line p-3" onSubmit={event=>{event.preventDefault();void submitProviderReschedule(row);}}>
        <div><h3 className="font-semibold">Change appointment time</h3><p className="mt-1 text-xs text-muted">Select the new time in the professional timezone ({timezone}). The customer will be notified and the reason will be recorded.</p></div>
        <label className="block text-sm font-medium" htmlFor={'provider-reschedule-time-'+row.id}>New date and time</label>
        <input id={'provider-reschedule-time-'+row.id} className="field" type="datetime-local" required value={rescheduleStart} onChange={event=>setRescheduleStart(event.target.value)}/>
        <label className="block text-sm font-medium" htmlFor={'provider-reschedule-reason-'+row.id}>Reason</label>
        <textarea id={'provider-reschedule-reason-'+row.id} className="field w-full" rows={2} minLength={5} maxLength={500} required value={rescheduleReason} onChange={event=>setRescheduleReason(event.target.value)} placeholder="Explain why the appointment needs to move"/>
        <div className="flex flex-wrap gap-2"><button className="btn" type="submit" disabled={busy===row.id||!rescheduleStart||rescheduleReason.trim().length<5}>{busy===row.id?'Saving…':'Confirm new time'}</button><button type="button" className="btn-ghost" disabled={busy===row.id} onClick={()=>setRescheduleTarget(null)}>Keep current time</button></div>
      </form>}
      {reasonTarget?.booking.id===row.id&&<form className="mt-4 space-y-3 rounded-xl border border-danger/30 bg-danger/5 p-3" onSubmit={event=>{event.preventDefault();if(reasonDraft.trim().length<5){setError('Enter a reason of at least five characters.');return;}void act(row,reasonTarget.action,reasonDraft.trim());}}>
        <div><h3 className="font-semibold">{reasonTarget.action==='decline'?'Decline booking':reasonTarget.action==='cancel'?'Cancel booking':'Mark appointment as no-show'}</h3><p className="mt-1 text-xs text-muted">{reasonTarget.action==='no_show'?'Record why the customer did not attend. The appointment must have passed its scheduled end time.':'A reason is required and will be recorded in the booking history.'}</p></div>
        <label className="block text-sm font-medium" htmlFor={'booking-reason-' + row.id}>Reason</label>
        <textarea id={'booking-reason-' + row.id} required minLength={5} maxLength={500} value={reasonDraft} onChange={event=>setReasonDraft(event.target.value)} rows={3} className="field w-full" placeholder={reasonTarget.action==='no_show'?'e.g. Customer did not arrive or respond':'Enter the reason for this booking decision'} />
        <div className="flex flex-wrap gap-2"><button type="submit" disabled={busy===row.id||reasonDraft.trim().length<5} className="btn">{busy===row.id?'Saving…':'Confirm action'}</button><button type="button" disabled={busy===row.id} onClick={()=>{setReasonTarget(null);setReasonDraft('');}} className="btn-ghost">Keep booking</button></div>
      </form>}
      {expanded[row.id]&&details[row.id]&&<section className="mt-4 space-y-4 border-t border-line pt-4">
        <div><h3 className="font-semibold">Customer information</h3><p className="mt-1 text-sm">{details[row.id].booking.customer.full_name??'Customer'}</p>{['confirmed','in_service'].includes(row.status)?<div className="mt-1 flex flex-wrap gap-3 text-sm">{details[row.id].booking.customer.phone&&<a className="link" href={`tel:${details[row.id].booking.customer.phone}`}>{details[row.id].booking.customer.phone}</a>}{details[row.id].booking.customer.email&&<a className="link" href={`mailto:${details[row.id].booking.customer.email}`}>{details[row.id].booking.customer.email}</a>}</div>:<p className="mt-2 text-xs text-muted">{row.status==='pending'?'Customer contact details and private mobile destination are shared after you accept this booking.':'Private customer contact details are not available for this booking status.'}</p>}</div>
        {details[row.id].booking.notes&&<div><h3 className="font-semibold">Customer notes</h3><p className="mt-1 whitespace-pre-wrap text-sm text-muted">{details[row.id].booking.notes}</p></div>}
        {row.delivery_mode==='mobile'&&destinations[row.id]&&<div className="rounded-xl border border-line p-3"><h3 className="flex items-center gap-2 font-semibold"><MapPin size={16}/>Private service destination</h3><p className="mt-1 text-sm">{destinations[row.id]?.address_text}</p><p className="text-sm text-muted">{destinations[row.id]?.region_name}</p>{destinations[row.id]?.access_instructions&&<p className="mt-2 text-sm text-muted">Access: {destinations[row.id]?.access_instructions}</p>}<a className="link mt-2 inline-block" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${destinations[row.id]?.latitude},${destinations[row.id]?.longitude}`}>Open destination in Google Maps</a><p className="mt-2 text-xs text-muted">This address is private and shown only to authorized booking participants.</p></div>}
        <div><h3 className="font-semibold">Booking history</h3>{details[row.id].events.length?<ol className="mt-2 space-y-2">{details[row.id].events.map(event=><li key={event.id} className="text-sm"><span className="font-medium">{event.event_type.replaceAll('.',' · ').replaceAll('_',' ')}</span><span className="text-muted"> · {when(event.created_at,timezone)}{event.actor_name? ` · ${event.actor_name}`:''}</span>{event.reason&&<p className="text-xs text-muted">{event.reason}</p>}</li>)}</ol>:<p className="mt-1 text-sm text-muted">No additional booking events.</p>}</div>
      </section>}
    </li>)}</ul>}
  </div>;
}
