'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';

type Location = { id:string; location_type:string; label:string|null; public_address:string|null; private_address:string|null; region_id:string|null; latitude:number|null; longitude:number|null; exact_address_visibility:string; is_public:boolean; active:boolean };
type Area = { id:string; area_type:string; region_id:string|null; origin_location_id:string|null; radius_meters:number|null; travel_fee_minor:number|null; currency_code:string; active:boolean };
type Rule = { id:string; weekday:number; start_time:string; end_time:string; active:boolean };
type Exception = { id:string; exception_date:string; exception_type:string; start_time:string|null; end_time:string|null; reason:string|null };
type TimeOff = { id:string; starts_at:string; ends_at:string; reason:string|null; status:string };
type Service = { id:string; name:string; delivery_modes:string[]; publication_status:string };

function localDateTimeToIso(value:string,timeZone:string):string {
  const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if(!match) throw new Error('Enter a valid local date and time.');
  const [,year,month,day,hour,minute]=match;
  const target=Date.UTC(Number(year),Number(month)-1,Number(day),Number(hour),Number(minute));
  const check=new Date(target);
  if(check.getUTCFullYear()!==Number(year)||check.getUTCMonth()+1!==Number(month)||check.getUTCDate()!==Number(day)||Number(hour)>23||Number(minute)>59) throw new Error('Enter a valid local date and time.');
  const formatter=new Intl.DateTimeFormat('en-GB',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  let instant=target;
  for(let i=0;i<4;i++) {
    const parts=Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part=>[part.type,part.value]));
    const represented=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute),Number(parts.second));
    const delta=target-represented;
    instant+=delta;
    if(delta===0) break;
  }
  const resultParts=Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part=>[part.type,part.value]));
  if(Number(resultParts.year)!==Number(year)||Number(resultParts.month)!==Number(month)||Number(resultParts.day)!==Number(day)||Number(resultParts.hour)!==Number(hour)||Number(resultParts.minute)!==Number(minute)) throw new Error('That local time does not exist in the professional timezone. Choose another time.');
  return new Date(instant).toISOString();
}

function formatInTimeZone(value:string,timeZone:string):string {
  return new Intl.DateTimeFormat('en-KE',{timeZone,dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
}
const weekdays = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

export function IndependentProviderSettings({ accountId, profileId, timezone, regions, initialSettings, initialRules, initialExceptions, initialTimeOff, canManageProviderSettings }: {
  accountId:string; profileId:string; timezone:string; regions:{id:string;name:string;region_type:string}[]; canManageProviderSettings:boolean;
  initialSettings:{locations:Location[];service_areas:Area[];services:Service[]};
  initialRules:Rule[]; initialExceptions:Exception[]; initialTimeOff:TimeOff[];
}) {
  const db=createClient(); const router=useRouter();
  const [locations,setLocations]=useState(initialSettings.locations??[]);
  const [areas,setAreas]=useState(initialSettings.service_areas??[]);
  const [rules,setRules]=useState(initialRules); const [exceptions,setExceptions]=useState(initialExceptions); const [timeOff,setTimeOff]=useState(initialTimeOff); const [services,setServices]=useState(initialSettings.services??[]);
  const [kind,setKind]=useState('independent_studio'); const [label,setLabel]=useState('');
  const [publicAddress,setPublicAddress]=useState(''); const [privateAddress,setPrivateAddress]=useState('');
  const [regionId,setRegionId]=useState(regions[0]?.id??''); const [lat,setLat]=useState(''); const [lng,setLng]=useState('');
  const [visibility,setVisibility]=useState('confirmed_booking_only'); const [isPublic,setIsPublic]=useState(true);
  const [originId,setOriginId]=useState(''); const [radius,setRadius]=useState('10000'); const [fee,setFee]=useState('0');
  const [weekday,setWeekday]=useState('1'); const [start,setStart]=useState('09:00'); const [end,setEnd]=useState('17:00');
  const [offStart,setOffStart]=useState(''); const [offEnd,setOffEnd]=useState(''); const [offReason,setOffReason]=useState('');
  const [exceptionDate,setExceptionDate]=useState(''); const [exceptionType,setExceptionType]=useState('closed');
  const [exceptionStart,setExceptionStart]=useState('09:00'); const [exceptionEnd,setExceptionEnd]=useState('17:00'); const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [notice,setNotice]=useState(''); const [locatingOrigin,setLocatingOrigin]=useState(false);
  const activeOrigins=useMemo(()=>locations.filter(l=>l.active && l.location_type==='mobile_base' && l.latitude!==null && l.longitude!==null),[locations]);
  async function run(action:()=>Promise<{error:any}>, success:string) {
    setBusy(true);setError('');setNotice('');
    const result=await action();
    if(result.error) setError('Could not save this change. Check the details and your provider permissions.');
    else {setNotice(success);router.refresh();}
    setBusy(false);
  }
  function useCurrentOriginCoordinates() {
    setError('');
    if(!navigator.geolocation){setError('This device does not support location access. Enter the coordinates manually.');return;}
    setLocatingOrigin(true);
    navigator.geolocation.getCurrentPosition(
      position=>{setLat(position.coords.latitude.toFixed(6));setLng(position.coords.longitude.toFixed(6));setLocatingOrigin(false);},
      geoError=>{setError(geoError.code===1?'Location permission was denied. Enter coordinates manually.':'Your location could not be determined. Enter coordinates manually.');setLocatingOrigin(false);},
      {enableHighAccuracy:true,timeout:12000,maximumAge:60000}
    );
  }
  async function saveLocation(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await run(async()=>{
      const {data,error}=await db.rpc('save_independent_provider_location',{
        p_provider_account_id:accountId,p_location_id:null,p_location_type:kind,p_label:label.trim()||null,
        p_public_address:kind==='mobile_base'?null:(publicAddress.trim()||null),
        p_private_address:kind==='mobile_base'?(privateAddress.trim()||null):null,
        p_region_id:regionId||null,p_latitude:lat?Number(lat):null,p_longitude:lng?Number(lng):null,
        p_exact_address_visibility:kind==='mobile_base'?'private':visibility,
        p_is_public:kind==='mobile_base'?false:isPublic
      });
      if(!error && data) setLocations(old=>[...old,{id:data,location_type:kind,label:label||null,public_address:kind==='mobile_base'?null:publicAddress||null,private_address:kind==='mobile_base'?privateAddress||null:null,region_id:regionId||null,latitude:lat?Number(lat):null,longitude:lng?Number(lng):null,exact_address_visibility:kind==='mobile_base'?'private':visibility,is_public:kind==='mobile_base'?false:isPublic,active:true}]);
      return {error};
    },'Location saved. Mobile base details are kept private.');
    setLabel('');setPublicAddress('');setPrivateAddress('');setLat('');setLng('');
  }
  async function toggleLocation(l:Location) {
    await run(async()=>{const {error}=await db.rpc('set_independent_provider_location_active',{p_provider_account_id:accountId,p_location_id:l.id,p_active:!l.active});if(!error)setLocations(old=>old.map(x=>x.id===l.id?{...x,active:!x.active}:x));return {error};},'Location status updated.');
  }
  async function saveArea(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(!originId){setError('Choose an active location with coordinates as the mobile service origin.');return;}
    await run(async()=>{
      const {data,error}=await db.rpc('save_independent_provider_service_area',{
        p_provider_account_id:accountId,p_service_area_id:null,p_area_type:'radius',p_region_id:null,
        p_origin_location_id:originId,p_radius_meters:Number(radius),p_travel_fee_minor:Math.round(Number(fee)*100),p_currency_code:'KES'
      });
      if(!error && data)setAreas(old=>[...old,{id:data,area_type:'radius',region_id:null,origin_location_id:originId,radius_meters:Number(radius),travel_fee_minor:Math.round(Number(fee)*100),currency_code:'KES',active:true}]);
      return {error};
    },'Mobile service area saved.');
  }
  async function toggleArea(a:Area) {
    await run(async()=>{const {error}=await db.rpc('set_independent_provider_service_area_active',{p_provider_account_id:accountId,p_service_area_id:a.id,p_active:!a.active});if(!error)setAreas(old=>old.map(x=>x.id===a.id?{...x,active:!x.active}:x));return {error};},'Service area status updated.');
  }
  async function addRule(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await run(async()=>{
      const {data:{user}}=await db.auth.getUser(); if(!user)return {error:new Error('Session required')};
      const {data,error}=await db.from('professional_availability_rules').insert({provider_account_id:accountId,professional_profile_id:profileId,weekday:Number(weekday),start_time:start,end_time:end}).select('id,weekday,start_time,end_time,active').single();
      if(!error && data)setRules(old=>[...old,data]); return {error};
    },'Weekly availability added.');
  }
  async function removeRule(rule:Rule) {
    await run(async()=>{const {error}=await db.from('professional_availability_rules').delete().eq('id',rule.id).eq('provider_account_id',accountId);if(!error)setRules(old=>old.filter(x=>x.id!==rule.id));return {error};},'Availability rule removed.');
  }
  async function addException(e:FormEvent<HTMLFormElement>) {
    e.preventDefault(); if(!exceptionDate){setError('Choose a date for this exception.');return;}
    await run(async()=>{
      const payload={provider_account_id:accountId,professional_profile_id:profileId,exception_date:exceptionDate,exception_type:exceptionType,start_time:exceptionType==='custom_hours'?exceptionStart:null,end_time:exceptionType==='custom_hours'?exceptionEnd:null,reason:reason.trim()||null};
      const {data,error}=await db.from('professional_availability_exceptions').insert(payload).select('id,exception_date,exception_type,start_time,end_time,reason').single();
      if(!error && data)setExceptions(old=>[...old,data]);return {error};
    },'Availability exception added.');
  }
  async function removeException(x:Exception) {
    await run(async()=>{const {error}=await db.from('professional_availability_exceptions').delete().eq('id',x.id).eq('provider_account_id',accountId);if(!error)setExceptions(old=>old.filter(y=>y.id!==x.id));return {error};},'Exception removed.');
  }

  async function toggleDelivery(service:Service, mode:'studio'|'mobile') {
    const next=service.delivery_modes.includes(mode)?service.delivery_modes.filter(x=>x!==mode):[...service.delivery_modes,mode];
    if(!next.length){setError('At least one delivery mode must remain selected.');return;}
    await run(async()=>{const {error}=await db.rpc('set_independent_service_delivery_modes',{p_provider_account_id:accountId,p_service_id:service.id,p_delivery_modes:next});if(!error)setServices(old=>old.map(s=>s.id===service.id?{...s,delivery_modes:next}:s));return {error};},'Service delivery options updated.');
  }
  async function addTimeOff(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    let startsAt:string,endAt:string;
    try { startsAt=localDateTimeToIso(offStart,timezone); endAt=localDateTimeToIso(offEnd,timezone); }
    catch(error) { setError(error instanceof Error?error.message:'Choose valid local date and times.'); return; }
    if(new Date(endAt)<=new Date(startsAt)){setError('Choose an end time after the start time.');return;}
    await run(async()=>{const {data:{user}}=await db.auth.getUser();if(!user)return {error:new Error('Session required')};
      const {data,error}=await db.from('professional_time_off').insert({provider_account_id:accountId,professional_profile_id:profileId,starts_at:startsAt,ends_at:endAt,reason:offReason.trim()||null,created_by:user.id}).select('id,starts_at,ends_at,reason,status').single();
      if(!error&&data)setTimeOff(old=>[...old,data]);return {error};},'Time-off request submitted.');
    setOffStart('');setOffEnd('');setOffReason('');
  }
  async function cancelTimeOff(item:TimeOff) {
    await run(async()=>{const {error}=await db.from('professional_time_off').delete().eq('id',item.id).eq('provider_account_id',accountId).eq('status','pending');if(!error)setTimeOff(old=>old.filter(x=>x.id!==item.id));return {error};},'Pending time-off request cancelled.');
  }

  return <div className="space-y-6">
    {error&&<p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
    {notice&&<p role="status" className="rounded-xl bg-champagne/40 p-3 text-sm">{notice}</p>}
    {canManageProviderSettings ? (
      <>
    <section className="card space-y-4">
      <div><p className="eyebrow">Step 3 · Locations</p><h2 className="text-xl font-semibold">Where customers can meet you</h2><p className="text-sm text-muted">Studio and meeting-point summaries can be public. Mobile base addresses are private and never shown in marketplace results.</p></div>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={saveLocation}>
        <label className="text-sm font-medium">Location type<select className="input mt-1 w-full" value={kind} onChange={e=>setKind(e.target.value)}><option value="independent_studio">Independent studio</option><option value="meeting_point">Meeting point</option><option value="mobile_base">Private mobile base</option></select></label>
        <label className="text-sm font-medium">Label<input className="input mt-1 w-full" value={label} onChange={e=>setLabel(e.target.value)} maxLength={120} placeholder="e.g. Westlands studio" /></label>
        {kind==='mobile_base'?<label className="text-sm font-medium sm:col-span-2">Private base address<textarea className="input mt-1 w-full" rows={2} value={privateAddress} onChange={e=>setPrivateAddress(e.target.value)} maxLength={500} placeholder="Only you and authorized booking participants can access this." /></label>:<label className="text-sm font-medium sm:col-span-2">Public address or meeting instructions<textarea className="input mt-1 w-full" rows={2} value={publicAddress} onChange={e=>setPublicAddress(e.target.value)} maxLength={500} /></label>}
        <label className="text-sm font-medium">Region<select className="input mt-1 w-full" value={regionId} onChange={e=>setRegionId(e.target.value)}><option value="">Choose region</option>{regions.map(r=><option key={r.id} value={r.id}>{r.name} ({r.region_type})</option>)}</select></label>
        <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">Exact coordinates for this location</p><button type="button" className="btn-ghost text-sm" onClick={useCurrentOriginCoordinates} disabled={locatingOrigin}>{locatingOrigin?'Locating…':'Use my current location'}</button></div>
        <label className="text-sm font-medium">Latitude<input className="input mt-1 w-full" type="number" step="any" min="-90" max="90" value={lat} onChange={e=>setLat(e.target.value)} /></label>
        <label className="text-sm font-medium">Longitude<input className="input mt-1 w-full" type="number" step="any" min="-180" max="180" value={lng} onChange={e=>setLng(e.target.value)} /></label>
        <p className="sm:col-span-2 text-xs text-muted">For a private mobile base, coordinates are used only to calculate travel coverage and are never included in public marketplace results.</p>
        {kind!=='mobile_base'&&<><label className="text-sm font-medium">Exact address visibility<select className="input mt-1 w-full" value={visibility} onChange={e=>setVisibility(e.target.value)}><option value="confirmed_booking_only">Confirmed booking only</option><option value="private">Private</option><option value="public">Public</option></select></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isPublic} onChange={e=>setIsPublic(e.target.checked)} /> Show this location in the marketplace</label></>}
        <div className="sm:col-span-2"><button className="btn" disabled={busy}>{busy?'Saving…':'Save location'}</button></div>
      </form>
      <div className="space-y-2">{locations.map(l=><div key={l.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3"><div><p className="font-medium">{l.label||l.location_type.replace('_',' ')}</p><p className="text-xs text-muted">{l.location_type.replaceAll('_',' ')} · {l.location_type==='mobile_base'?'Private address':l.public_address||'No public address'} · {l.active?'Active':'Inactive'}</p></div><button className="btn-ghost text-sm" disabled={busy} onClick={()=>toggleLocation(l)}>{l.active?'Deactivate':'Activate'}</button></div>)}</div>
    </section>
    <section className="card space-y-4">
      <div><p className="eyebrow">Step 4 · Mobile coverage</p><h2 className="text-xl font-semibold">Define where you travel</h2><p className="text-sm text-muted">Radius-based coverage needs a saved origin with coordinates. Travel fees are entered in KES.</p></div>
      {!activeOrigins.length?<p className="text-sm text-muted">Save an active location with latitude and longitude before setting a radius.</p>:<form className="grid gap-3 sm:grid-cols-2" onSubmit={saveArea}>
        <label className="text-sm font-medium sm:col-span-2">Origin location<select className="input mt-1 w-full" value={originId} onChange={e=>setOriginId(e.target.value)}><option value="">Choose origin</option>{activeOrigins.map(l=><option key={l.id} value={l.id}>{l.label||l.location_type}</option>)}</select></label>
        <label className="text-sm font-medium">Travel radius (km)<input className="input mt-1 w-full" type="number" min="1" max="100" value={Number(radius)/1000} onChange={e=>setRadius(String(Math.round(Number(e.target.value)*1000)))} /></label>
        <label className="text-sm font-medium">Travel fee (KES)<input className="input mt-1 w-full" type="number" min="0" step="1" value={fee} onChange={e=>setFee(e.target.value)} /></label>
        <div className="sm:col-span-2"><button className="btn" disabled={busy||!originId}>Save mobile coverage</button></div>
      </form>}
      <div className="space-y-2">{areas.map(a=><div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3"><div><p className="font-medium">{a.area_type==='radius'?((a.radius_meters??0)/1000)+' km radius':'Region coverage'}</p><p className="text-xs text-muted">{a.currency_code} {((a.travel_fee_minor??0)/100).toLocaleString('en-KE')} travel fee · {a.active?'Active':'Inactive'}</p></div><button className="btn-ghost text-sm" disabled={busy} onClick={()=>toggleArea(a)}>{a.active?'Deactivate':'Activate'}</button></div>)}</div>
    </section>

    <section className="card space-y-4">
      <div><p className="eyebrow">Service delivery options</p><h2 className="text-xl font-semibold">Choose how each service is delivered</h2><p className="text-sm text-muted">Studio booking requires an active studio or meeting point. Mobile booking requires an active mobile service area. The database validates compatibility before publication.</p></div>
      {!services.length?<p className="text-sm text-muted">Add services in the professional setup page first.</p>:services.map(service=><div key={service.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3"><div><p className="font-medium">{service.name}</p><p className="text-xs text-muted capitalize">{service.publication_status.replace('_',' ')}</p></div><div className="flex gap-4 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={service.delivery_modes.includes('studio')} disabled={busy} onChange={()=>toggleDelivery(service,'studio')}/> Studio</label><label className="flex items-center gap-2"><input type="checkbox" checked={service.delivery_modes.includes('mobile')} disabled={busy} onChange={()=>toggleDelivery(service,'mobile')}/> Mobile</label></div></div>)}
    </section>
      </>
    ) : (
      <section className="card"><h2 className="text-lg font-semibold">Provider-wide settings</h2><p className="mt-2 text-sm text-muted">Only the provider owner, administrator or manager can manage shared locations, mobile service areas and service delivery settings. Your personal availability and time-off controls remain available below.</p></section>
    )}
    <section className="card space-y-4">
      <div><p className="eyebrow">Time off</p><h2 className="text-xl font-semibold">Request time away</h2><p className="text-sm text-muted">Requests are submitted as pending and follow the existing provider approval rules.</p></div>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={addTimeOff}>
        <label className="text-sm font-medium">Starts<input className="input mt-1 w-full" type="datetime-local" value={offStart} onChange={e=>setOffStart(e.target.value)} required /></label>
        <label className="text-sm font-medium">Ends<input className="input mt-1 w-full" type="datetime-local" value={offEnd} onChange={e=>setOffEnd(e.target.value)} required /></label>
        <label className="text-sm font-medium sm:col-span-2">Reason (optional)<input className="input mt-1 w-full" value={offReason} onChange={e=>setOffReason(e.target.value)} maxLength={500}/></label>
        <div className="sm:col-span-2"><button className="btn" disabled={busy}>Submit time-off request</button></div>
      </form>
      <div className="space-y-2">{timeOff.map(item=><div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3"><div><p className="text-sm font-medium">{formatInTimeZone(item.starts_at,timezone)} – {formatInTimeZone(item.ends_at,timezone)}</p><p className="text-xs text-muted capitalize">{item.status}{item.reason?' · '+item.reason:''}</p></div>{item.status==='pending'&&<button className="btn-ghost text-sm" disabled={busy} onClick={()=>cancelTimeOff(item)}>Cancel request</button>}</div>)}{!timeOff.length&&<p className="text-sm text-muted">No time-off requests.</p>}</div>
    </section>
    <section className="card space-y-4">
      <div><p className="eyebrow">Step 5 · Weekly availability</p><h2 className="text-xl font-semibold">Set your regular working hours</h2><p className="text-sm text-muted">Times use your professional profile timezone ({timezone}).</p></div>
      <form className="grid gap-3 sm:grid-cols-4" onSubmit={addRule}>
        <label className="text-sm font-medium">Day<select className="input mt-1 w-full" value={weekday} onChange={e=>setWeekday(e.target.value)}>{weekdays.map((d,i)=><option key={d} value={i}>{d}</option>)}</select></label>
        <label className="text-sm font-medium">Start<input className="input mt-1 w-full" type="time" value={start} onChange={e=>setStart(e.target.value)} required /></label>
        <label className="text-sm font-medium">End<input className="input mt-1 w-full" type="time" value={end} onChange={e=>setEnd(e.target.value)} required /></label>
        <div className="flex items-end"><button className="btn w-full" disabled={busy}>Add hours</button></div>
      </form>
      <div className="space-y-2">{rules.map(r=><div key={r.id} className="flex items-center justify-between rounded-xl border border-line p-3"><p className="text-sm"><span className="font-medium">{weekdays[r.weekday]}</span> · {r.start_time.slice(0,5)}–{r.end_time.slice(0,5)}</p><button className="btn-ghost text-sm" disabled={busy} onClick={()=>removeRule(r)}>Remove</button></div>)}{!rules.length&&<p className="text-sm text-muted">No weekly hours configured yet.</p>}</div>
    </section>
    <section className="card space-y-4">
      <div><p className="eyebrow">Step 6 · Date exceptions</p><h2 className="text-xl font-semibold">Close or change hours for a date</h2></div>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={addException}>
        <label className="text-sm font-medium">Date<input className="input mt-1 w-full" type="date" value={exceptionDate} onChange={e=>setExceptionDate(e.target.value)} required /></label>
        <label className="text-sm font-medium">Exception<select className="input mt-1 w-full" value={exceptionType} onChange={e=>setExceptionType(e.target.value)}><option value="closed">Closed all day</option><option value="custom_hours">Custom hours</option></select></label>
        {exceptionType==='custom_hours'&&<><label className="text-sm font-medium">Start<input className="input mt-1 w-full" type="time" value={exceptionStart} onChange={e=>setExceptionStart(e.target.value)} required /></label><label className="text-sm font-medium">End<input className="input mt-1 w-full" type="time" value={exceptionEnd} onChange={e=>setExceptionEnd(e.target.value)} required /></label></>}
        <label className="text-sm font-medium sm:col-span-2">Reason (optional)<input className="input mt-1 w-full" value={reason} onChange={e=>setReason(e.target.value)} maxLength={500} /></label>
        <div className="sm:col-span-2"><button className="btn" disabled={busy}>Add exception</button></div>
      </form>
      <div className="space-y-2">{exceptions.map(x=><div key={x.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3"><p className="text-sm"><span className="font-medium">{x.exception_date}</span> · {x.exception_type==='closed'?'Closed':x.start_time?.slice(0,5)+'–'+x.end_time?.slice(0,5)}{x.reason?' · '+x.reason:''}</p><button className="btn-ghost text-sm" disabled={busy} onClick={()=>removeException(x)}>Remove</button></div>)}{!exceptions.length&&<p className="text-sm text-muted">No date exceptions added.</p>}</div>
    </section>
  </div>;
}
