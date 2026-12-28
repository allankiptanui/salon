'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Clock, Loader2, MapPin } from 'lucide-react';
import { createClient } from '@/lib/supabase/browser';

type Service = { service_id:string; name:string; duration_minutes:number; price_minor:number; promotional_price_minor:number|null; currency_code:string; delivery_modes:string[] };
type Studio = { location_id:string; location_type:string; label:string; region:string|null; public_address:string|null };
type Area = { region_id:string|null; area_type:string; region:string|null; radius_km:number|null; travel_fee_minor:number; currency_code:string };
type Region = { region_id:string; name:string; region_type:string; parent_id:string|null };
type Options = { professional_id:string; timezone:string; services:Service[]; studio_locations:Studio[]; mobile_service_areas:Area[]; destination_regions:Region[] };

const formatPrice=(minor:number,currency:string)=>new Intl.NumberFormat('en-KE',{style:'currency',currency,maximumFractionDigits:0}).format(minor/100);
function todayInTimeZone(timeZone:string):string {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const values=Object.fromEntries(parts.map(part=>[part.type,part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function IndependentBooking({ options, initialServiceId, initialDate, initialSlot }: {
  options:Options; initialServiceId?:string; initialDate?:string; initialSlot?:string;
}) {
  const [serviceId,setServiceId]=useState(()=>options.services.some(s=>s.service_id===initialServiceId)?initialServiceId!:options.services[0]?.service_id??'');
  const [date,setDate]=useState(initialDate??'');
  const [slots,setSlots]=useState<string[]>([]);
  const [slot,setSlot]=useState(initialSlot??'');
  const [holdId,setHoldId]=useState<string|null>(null);
  const [holdExpiresAt,setHoldExpiresAt]=useState<number|null>(null);
  const [holdSeconds,setHoldSeconds]=useState(0);
  const [confirming,setConfirming]=useState(false);
  const initialService=options.services.find(s=>s.service_id===initialServiceId)??options.services[0];
  const [delivery,setDelivery]=useState<'studio'|'mobile'>(initialService?.delivery_modes?.includes('studio')?'studio':'mobile');
  const [locationId,setLocationId]=useState(options.studio_locations[0]?.location_id??'');
  const [regionId,setRegionId]=useState('');
  const [address,setAddress]=useState('');
  const [latitude,setLatitude]=useState('');
  const [longitude,setLongitude]=useState('');
  const [locating,setLocating]=useState(false);
  const [geocoding,setGeocoding]=useState(false);
  const [geocodeError,setGeocodeError]=useState('');
  const [addressCandidates,setAddressCandidates]=useState<Array<{place_id:string;formatted_address:string;latitude:number;longitude:number}>>([]);
  const [instructions,setInstructions]=useState('');
  const [loading,setLoading]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const service=options.services.find(x=>x.service_id===serviceId);
  useEffect(()=>{if(!holdExpiresAt){setHoldSeconds(0);return;}const tick=()=>{const remaining=Math.max(0,Math.ceil((holdExpiresAt-Date.now())/1000));setHoldSeconds(remaining);if(remaining===0){setHoldId(null);setHoldExpiresAt(null);setMessage('Your five-minute hold expired. Check availability and reserve a time again.');setSlot('');setSlots([]);}};tick();const timer=window.setInterval(tick,1000);return()=>window.clearInterval(timer);},[holdExpiresAt]);
  const modes=service?.delivery_modes??[];
  const availableModes=useMemo(()=>modes.filter(x=>x==='studio'||(x==='mobile'&&options.mobile_service_areas.length>0)),[modes,options.mobile_service_areas]);
  const destinationRegions=options.destination_regions??[];

  async function findDestinationAddress() {
    setGeocodeError(''); setAddressCandidates([]);
    if(address.trim().length<5){setGeocodeError('Enter a more complete destination address.');return;}
    setGeocoding(true);
    try {
      const response=await fetch('/api/marketplace/geocode',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({address:address.trim()})
      });
      const payload=await response.json() as {candidates?:Array<{place_id:string;formatted_address:string;latitude:number;longitude:number}>;error?:string};
      if(!response.ok)throw new Error(payload.error||'Address lookup failed.');
      if(!payload.candidates?.length){setGeocodeError('No matching Kenyan address was found. Add an estate, street or nearby landmark.');return;}
      setAddressCandidates(payload.candidates);
    } catch(error) {
      setGeocodeError(error instanceof Error?error.message:'Address lookup failed.');
    } finally {setGeocoding(false);}
  }

  function chooseDestination(candidate:{formatted_address:string;latitude:number;longitude:number}) {
    setAddress(candidate.formatted_address);setLatitude(candidate.latitude.toFixed(6));setLongitude(candidate.longitude.toFixed(6));
    setAddressCandidates([]);setGeocodeError('');
  }

  function useCurrentLocation() {
    setError('');
    if(!navigator.geolocation){setError('This device does not support location access. Enter coordinates manually.');return;}
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      position=>{setLatitude(position.coords.latitude.toFixed(6));setLongitude(position.coords.longitude.toFixed(6));setLocating(false);},
      geoError=>{setError(geoError.code===1?'Location permission was denied. Enter coordinates manually.':'Your location could not be determined. Enter coordinates manually.');setLocating(false);},
      {enableHighAccuracy:true,timeout:12000,maximumAge:60000}
    );
  }

  async function loadSlots() {
    setError('');setMessage('');setSlots([]);setSlot('');
    if(!date||!serviceId){setError('Choose a service and date first.');return;}
    setLoading(true);
    try {
      const response=await fetch('/api/marketplace/public/availability',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({p_date:date,p_service_ids:[serviceId]})
      });
      const payload=await response.json() as {data?:Array<{slots?:string[]}>};
      if(!response.ok||!payload.data){setError('Availability could not be loaded. Please try again.');return;}
      const preview=payload.data[0] as {slots?:string[]}|undefined;
      setSlots(preview?.slots??[]);
    } catch {
      setError('The connection was interrupted while loading availability. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function validateBookingDetails():boolean {
    if(!slot||!service){setError('Choose an available time.');return false;}
    if(delivery==='studio'&&!locationId){setError('This professional has no bookable studio location configured.');return false;}
    if(delivery==='mobile'&&(!regionId||address.trim().length<8||latitude.trim()===''||longitude.trim()==='')){setError('Choose a destination region, enter the full address, and pin the destination on the map or enter its coordinates.');return false;}
    if(delivery==='mobile'&&(!Number.isFinite(Number(latitude))||!Number.isFinite(Number(longitude))||Number(latitude)<-90||Number(latitude)>90||Number(longitude)<-180||Number(longitude)>180)){setError('Enter valid destination coordinates.');return false;}
    return true;
  }

  async function reserveSlot() {
    setError('');setMessage('');
    if(holdId){setMessage('A five-minute hold is already active. Confirm it or wait for it to expire.');return;}
    if(!validateBookingDetails())return;
    setLoading(true);
    try {
      const db=createClient();
      const {data:{user},error:authError}=await db.auth.getUser();
      if(authError||!user){
        const nextUrl=new URL(window.location.href);
        nextUrl.searchParams.set('service',serviceId);nextUrl.searchParams.set('date',date);nextUrl.searchParams.set('slot',slot);
        window.location.assign('/login?next='+encodeURIComponent(nextUrl.pathname+nextUrl.search+'#book'));
        return;
      }
      const {data:hold,error:holdError}=await db.rpc('hold_independent_booking_slot',{
        p_professional_profile_id:options.professional_id,p_independent_service_id:serviceId,
        p_start:slot,p_idempotency_key:crypto.randomUUID()
      });
      if(holdError||!hold){setError('This time could not be reserved. It may have just been booked; check availability and try another time.');setSlots([]);setSlot('');return;}
      setHoldId(String(hold));setHoldExpiresAt(Date.now()+5*60*1000);
      setMessage('Time held for five minutes. Review your details and confirm before the countdown ends.');
    } catch {
      setError('The connection was interrupted while reserving. Check My independent bookings before retrying.');
    } finally {setLoading(false);}
  }

  async function confirmBooking() {
    setError('');setMessage('');
    if(!holdId||!holdExpiresAt||holdExpiresAt<=Date.now()){setHoldId(null);setHoldExpiresAt(null);setError('Your temporary hold has expired. Check availability and reserve again.');return;}
    if(!validateBookingDetails())return;
    if(confirming)return;
    setConfirming(true);setLoading(true);
    try {
      const db=createClient();
      const {data:appointmentId,error:confirmError}=await db.rpc('confirm_independent_booking_v2',{
        p_hold_id:holdId,p_notes:null,p_delivery_mode:delivery,
        p_provider_location_id:delivery==='studio'?locationId:null,
        p_destination_region_id:delivery==='mobile'?regionId:null,
        p_destination_address:delivery==='mobile'?address.trim():null,
        p_destination_latitude:delivery==='mobile'?Number(latitude):null,p_destination_longitude:delivery==='mobile'?Number(longitude):null,
        p_access_instructions:delivery==='mobile'?(instructions.trim()||null):null
      });
      if(confirmError||!appointmentId){
        const message=confirmError?.message??'booking_confirmation_failed';
        if(message.includes('slot_hold_expired')){setHoldId(null);setHoldExpiresAt(null);setSlots([]);setSlot('');setError('Your hold expired. Check availability and reserve another time.');}
        else if(message.includes('slot_unavailable')){setHoldId(null);setHoldExpiresAt(null);setSlots([]);setSlot('');setError('That time is no longer available. Check the latest times and reserve again.');}
        else setError('The booking was not confirmed. Your hold remains subject to its expiry; retry confirmation or check My independent bookings before starting another booking.');
        return;
      }
      setMessage('Booking request created. The professional must accept it before it is confirmed.');
      setHoldId(null);setHoldExpiresAt(null);setSlot('');setSlots([]);
      window.location.assign('/app/customer/independent-bookings');
    } catch {
      setError('We could not verify the confirmation response. Check My independent bookings before retrying; the server makes confirmation idempotent.');
    } finally {setConfirming(false);setLoading(false);}
  }

  function releaseLocalHold() {
    setHoldId(null);setHoldExpiresAt(null);setSlot('');setSlots([]);
    setMessage('The booking hold has been cleared from this screen. Any unconfirmed server hold will expire automatically within five minutes.');
  }

  return <section className="card mt-8" id="book">
    <p className="eyebrow">Book this professional</p><h2 className="mt-1 text-2xl font-semibold">Choose a service and time</h2>
    <div className="mt-5 grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-medium">Service<select className="field mt-1" value={serviceId} disabled={!!holdId} onChange={e=>{setServiceId(e.target.value);setHoldId(null);setHoldExpiresAt(null);setDelivery(options.services.find(x=>x.service_id===e.target.value)?.delivery_modes?.includes('studio')?'studio':'mobile');setSlots([]);setSlot('')}}>
        {options.services.map(s=><option key={s.service_id} value={s.service_id}>{s.name} · {formatPrice(s.promotional_price_minor??s.price_minor,s.currency_code)}</option>)}
      </select></label>
      <label className="text-sm font-medium">Date<input className="field mt-1" type="date" min={todayInTimeZone(options.timezone)} disabled={!!holdId} value={date} onChange={e=>{setDate(e.target.value);setSlots([]);setSlot('')}} /></label>
    </div>
    <div className="mt-4"><p className="text-sm font-medium">Where would you like the service?</p><div className="mt-2 flex flex-wrap gap-2">
      {availableModes.includes('studio')&&<button type="button" disabled={!!holdId} onClick={()=>{setDelivery('studio');setSlots([]);setSlot('')}} className={`rounded-full border px-4 py-2 text-sm ${delivery==='studio'?'border-brand bg-champagne text-brand':'border-line'}`}>Studio / meeting point</button>}
      {availableModes.includes('mobile')&&<button type="button" disabled={!!holdId} onClick={()=>{setDelivery('mobile');setSlots([]);setSlot('')}} className={`rounded-full border px-4 py-2 text-sm ${delivery==='mobile'?'border-brand bg-champagne text-brand':'border-line'}`}>At my location</button>}
    </div></div>
    {delivery==='studio'?<label className="mt-4 block text-sm font-medium">Location<select className="field mt-1" value={locationId} onChange={e=>{setLocationId(e.target.value);setSlots([]);setSlot('')}}>
      {options.studio_locations.map(l=><option key={l.location_id} value={l.location_id}>{l.label} · {l.region}</option>)}
    </select></label>:<div className="mt-4 grid gap-3">
      <label className="text-sm font-medium">Destination region<select className="field mt-1" value={regionId} onChange={e=>setRegionId(e.target.value)}><option value="">Choose region</option>
        {destinationRegions.map(r=><option key={r.region_id} value={r.region_id}>{r.name} · {r.region_type.replaceAll('_',' ')}</option>)}
      </select></label>
      <label className="text-sm font-medium">Full destination address<textarea className="field mt-1" rows={2} value={address} onChange={e=>{setAddress(e.target.value);setAddressCandidates([])}} placeholder="Building, street, estate, town" /></label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={findDestinationAddress} disabled={geocoding} className="btn-ghost text-sm">{geocoding?'Finding address…':'Find address with Google Maps'}</button>
        {geocodeError&&<p role="alert" className="text-xs text-danger">{geocodeError}</p>}
      </div>
      {addressCandidates.length>0&&<div className="grid gap-2">
        <p className="text-xs font-medium text-muted">Choose the matching destination</p>
        {addressCandidates.map(candidate=><button key={candidate.place_id} type="button" onClick={()=>chooseDestination(candidate)} className="rounded-xl border border-line p-3 text-left text-sm hover:border-brand">{candidate.formatted_address}</button>)}
      </div>}
      <div className="rounded-xl border border-line p-3 sm:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">Pin your service destination</p><button type="button" onClick={useCurrentLocation} disabled={locating} className="btn-ghost text-sm">{locating?'Locating…':'Use my current location'}</button></div>
        <p className="mt-1 text-xs text-muted">Allow location access when prompted, or enter the coordinates of the service address. Your coordinates are used privately to verify that the address is within the professional’s travel radius.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Latitude<input className="field mt-1" type="number" min="-90" max="90" step="any" value={latitude} onChange={e=>setLatitude(e.target.value)} placeholder="-1.286389" /></label>
          <label className="text-sm">Longitude<input className="field mt-1" type="number" min="-180" max="180" step="any" value={longitude} onChange={e=>setLongitude(e.target.value)} placeholder="36.817223" /></label>
        </div>
        {options.mobile_service_areas.some(a=>a.area_type==='radius')&&<p className="mt-2 text-xs text-muted">This professional offers radius-based mobile coverage. The server checks the pinned destination against the exact service radius before confirming your booking.</p>}
      </div>
      <label className="text-sm font-medium">Access instructions (optional)<input className="field mt-1" value={instructions} onChange={e=>setInstructions(e.target.value)} /></label>
    </div>}
    <button type="button" onClick={loadSlots} disabled={loading||!!holdId} className="btn-ghost mt-5 inline-flex items-center gap-2"><CalendarDays size={16}/>{loading?'Loading…':'Check available times'}</button>
    {slots.length>0&&<div className="mt-4"><p className="mb-2 text-sm font-medium">Available times</p><div className="flex flex-wrap gap-2">{slots.map(value=><button key={value} type="button" disabled={!!holdId} onClick={()=>setSlot(value)} className={`rounded-xl border px-3 py-2 text-sm ${slot===value?'border-brand bg-champagne text-brand':'border-line'}`}><Clock size={13} className="mr-1 inline"/>{new Date(value).toLocaleTimeString('en-KE',{hour:'numeric',minute:'2-digit',timeZone:options.timezone})}</button>)}</div></div>}
    {error&&<p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
    {message&&<p role="status" className="mt-4 text-sm text-success">{message}</p>}
    {holdId&&<div className="mt-5 rounded-xl border border-brand/30 bg-champagne/30 p-4" role="status">
      <p className="font-semibold text-brand">Your time is temporarily held</p>
      <p className="mt-1 text-sm">Complete confirmation within <strong>{Math.floor(holdSeconds/60)}:{String(holdSeconds%60).padStart(2,'0')}</strong>. The appointment remains a request until the professional accepts it.</p>
      <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={confirmBooking} disabled={loading||holdSeconds<=0} className="btn inline-flex items-center gap-2">{loading?<Loader2 size={16} className="animate-spin"/>:<CheckCircle2 size={16}/>}Confirm booking request</button><button type="button" onClick={releaseLocalHold} disabled={loading} className="btn-ghost text-sm">Stop confirming (hold expires automatically)</button></div>
    </div>}
    {!holdId&&<button type="button" onClick={reserveSlot} disabled={loading||!slot} className="btn mt-5 inline-flex items-center gap-2">{loading?<Loader2 size={16} className="animate-spin"/>:<CheckCircle2 size={16}/>}Reserve selected time</button>}
    <p className="mt-3 text-xs text-muted">A displayed time is only a preview. Reserving requires sign-in and creates a five-minute server-side hold. Confirmation creates a pending booking request; the professional must accept it before it becomes confirmed. Mobile destination details are private and shared only with authorised booking participants.</p>
  </section>;
}
