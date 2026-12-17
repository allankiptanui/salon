'use client';

import { useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Clock, Loader2, MapPin } from 'lucide-react';
import { createClient } from '@/lib/supabase/browser';

type Service = { service_id:string; name:string; duration_minutes:number; price_minor:number; promotional_price_minor:number|null; currency_code:string; delivery_modes:string[] };
type Studio = { location_id:string; location_type:string; label:string; region:string|null; public_address:string|null };
type Area = { region_id:string|null; area_type:string; region:string|null; radius_km:number|null; travel_fee_minor:number; currency_code:string };
type Options = { professional_id:string; timezone:string; services:Service[]; studio_locations:Studio[]; mobile_service_areas:Area[] };

const formatPrice=(minor:number,currency:string)=>new Intl.NumberFormat('en-KE',{style:'currency',currency,maximumFractionDigits:0}).format(minor/100);

export function IndependentBooking({ options }: { options:Options }) {
  const [serviceId,setServiceId]=useState(options.services[0]?.service_id??'');
  const [date,setDate]=useState('');
  const [slots,setSlots]=useState<string[]>([]);
  const [slot,setSlot]=useState('');
  const [delivery,setDelivery]=useState<'studio'|'mobile'>(options.services[0]?.delivery_modes?.includes('studio')?'studio':'mobile');
  const [locationId,setLocationId]=useState(options.studio_locations[0]?.location_id??'');
  const [regionId,setRegionId]=useState('');
  const [address,setAddress]=useState('');
  const [instructions,setInstructions]=useState('');
  const [loading,setLoading]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const service=options.services.find(x=>x.service_id===serviceId);
  const modes=service?.delivery_modes??[];
  const availableModes=useMemo(()=>modes.filter(x=>x==='studio'||(x==='mobile'&&options.mobile_service_areas.some(area=>area.area_type==='region'&&!!area.region_id))),[modes,options.mobile_service_areas]);

  async function loadSlots() {
    setError('');setMessage('');setSlots([]);setSlot('');
    if(!date||!serviceId){setError('Choose a service and date first.');return;}
    setLoading(true);
    const db=createClient();
    const {data:{user}}=await db.auth.getUser();
    if(!user){setError('Sign in with your customer account to view available times.');setLoading(false);return;}
    const {data,error:rpcError}=await db.rpc('get_independent_booking_slots',{p_professional_profile_id:options.professional_id,p_independent_service_id:serviceId,p_date:date});
    if(rpcError)setError('Availability could not be loaded. Please sign in and try again.');
    else setSlots((data??[]).map((x:{slot:string})=>x.slot));
    setLoading(false);
  }

  async function book() {
    setError('');setMessage('');
    if(!slot||!service){setError('Choose an available time.');return;}
    if(delivery==='studio'&&!locationId){setError('This professional has no bookable studio location configured.');return;}
    if(delivery==='mobile'&&(!regionId||address.trim().length<8)){setError('Choose your service area and enter the full destination address.');return;}
    setLoading(true);
    const db=createClient();
    const {data:{user}}=await db.auth.getUser();
    if(!user){setError('Please sign in with your customer account before booking.');setLoading(false);return;}
    const {data:hold,error:holdError}=await db.rpc('hold_independent_booking_slot',{
      p_professional_profile_id:options.professional_id,p_independent_service_id:serviceId,
      p_start:slot,p_idempotency_key:crypto.randomUUID()
    });
    if(holdError||!hold){setError(holdError?.message??'This time is no longer available.');setLoading(false);return;}
    const {data:appointment,error:confirmError}=await db.rpc('confirm_independent_booking_v2',{
      p_hold_id:hold,p_notes:null,p_delivery_mode:delivery,
      p_provider_location_id:delivery==='studio'?locationId:null,
      p_destination_region_id:delivery==='mobile'?regionId:null,
      p_destination_address:delivery==='mobile'?address.trim():null,
      p_destination_latitude:null,p_destination_longitude:null,
      p_access_instructions:delivery==='mobile'?(instructions.trim()||null):null
    });
    if(confirmError){setError(confirmError.message);setLoading(false);return;}
    setMessage('Your booking request has been submitted. You can track it in My independent bookings.');
    setSlot('');setSlots([]);setLoading(false);
    window.location.assign('/app/customer/independent-bookings');
  }

  return <section className="card mt-8" id="book">
    <p className="eyebrow">Book this professional</p><h2 className="mt-1 text-2xl font-semibold">Choose a service and time</h2>
    <div className="mt-5 grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-medium">Service<select className="field mt-1" value={serviceId} onChange={e=>{setServiceId(e.target.value);setDelivery(options.services.find(x=>x.service_id===e.target.value)?.delivery_modes?.includes('studio')?'studio':'mobile');setSlots([]);setSlot('')}}>
        {options.services.map(s=><option key={s.service_id} value={s.service_id}>{s.name} · {formatPrice(s.promotional_price_minor??s.price_minor,s.currency_code)}</option>)}
      </select></label>
      <label className="text-sm font-medium">Date<input className="field mt-1" type="date" min={new Date().toISOString().slice(0,10)} value={date} onChange={e=>{setDate(e.target.value);setSlots([]);setSlot('')}} /></label>
    </div>
    <div className="mt-4"><p className="text-sm font-medium">Where would you like the service?</p><div className="mt-2 flex flex-wrap gap-2">
      {availableModes.includes('studio')&&<button type="button" onClick={()=>setDelivery('studio')} className={`rounded-full border px-4 py-2 text-sm ${delivery==='studio'?'border-brand bg-champagne text-brand':'border-line'}`}>Studio / meeting point</button>}
      {availableModes.includes('mobile')&&<button type="button" onClick={()=>setDelivery('mobile')} className={`rounded-full border px-4 py-2 text-sm ${delivery==='mobile'?'border-brand bg-champagne text-brand':'border-line'}`}>At my location</button>}
    </div></div>
    {delivery==='studio'?<label className="mt-4 block text-sm font-medium">Location<select className="field mt-1" value={locationId} onChange={e=>setLocationId(e.target.value)}>
      {options.studio_locations.map(l=><option key={l.location_id} value={l.location_id}>{l.label} · {l.region}</option>)}
    </select></label>:<div className="mt-4 grid gap-3">
      <label className="text-sm font-medium">Service area<select className="field mt-1" value={regionId} onChange={e=>setRegionId(e.target.value)}><option value="">Choose area</option>
        {options.mobile_service_areas.filter(a=>a.area_type==='region'&&a.region_id).map((a,i)=><option key={i} value={a.region_id!}>{a.region} · Mobile service</option>)}
      </select></label>
      <label className="text-sm font-medium">Full destination address<textarea className="field mt-1" rows={2} value={address} onChange={e=>setAddress(e.target.value)} placeholder="Building, street, estate, town" /></label>
      <label className="text-sm font-medium">Access instructions (optional)<input className="field mt-1" value={instructions} onChange={e=>setInstructions(e.target.value)} /></label>
    </div>}
    <button type="button" onClick={loadSlots} disabled={loading} className="btn-ghost mt-5 inline-flex items-center gap-2"><CalendarDays size={16}/>{loading?'Loading…':'Check available times'}</button>
    {slots.length>0&&<div className="mt-4"><p className="mb-2 text-sm font-medium">Available times</p><div className="flex flex-wrap gap-2">{slots.map(value=><button key={value} type="button" onClick={()=>setSlot(value)} className={`rounded-xl border px-3 py-2 text-sm ${slot===value?'border-brand bg-champagne text-brand':'border-line'}`}><Clock size={13} className="mr-1 inline"/>{new Date(value).toLocaleTimeString('en-KE',{hour:'numeric',minute:'2-digit',timeZone:options.timezone})}</button>)}</div></div>}
    {error&&<p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
    {message&&<p role="status" className="mt-4 text-sm text-success">{message}</p>}
    <button type="button" onClick={book} disabled={loading||!slot} className="btn mt-5 inline-flex items-center gap-2">{loading?<Loader2 size={16} className="animate-spin"/>:<CheckCircle2 size={16}/>}Confirm booking</button>
    <p className="mt-3 text-xs text-muted">A time is reserved only when the booking confirmation succeeds. Mobile destination details are private and shared only with authorised booking participants.</p>
  </section>;
}
