'use client';

import { useCallback, useEffect, useRef, useState, useMemo, type FormEvent } from 'react';
import Link from 'next/link';
import { Search, MapPin, Sparkles, Clock, ArrowUpRight, Loader2 } from 'lucide-react';

type Listing = {
  service_id: string; professional_id: string; service_name: string;
  service_description: string | null; service_category: string | null;
  duration_minutes: number; price_minor: number; promotional_price_minor: number | null;
  currency_code: string; professional_name: string; headline: string | null;
  bio: string | null; years_experience: number | null; languages: string[] | null;
  specialties: string[] | null; timezone: string; location_options: unknown;
  mobile_service_areas: unknown; delivery_modes: string[]; availability_slots?: string[];
};
type Reputation = { average_rating:number; review_count:number };
type ReputationRow = { professional_profile_id:string; average_rating:number|string; review_count:number|string };

const money = (minor: number, currency: string) => new Intl.NumberFormat('en-KE', {
  style: 'currency', currency, maximumFractionDigits: 0
}).format(minor / 100);

export function IndependentMarketplace() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [deliveryMode, setDeliveryMode] = useState('');
  const [availabilityDate, setAvailabilityDate] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState<'recommended' | 'price_asc' | 'price_desc' | 'experience'>('recommended');
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [rows, setRows] = useState<Listing[]>([]);
  const [reputations,setReputations] = useState<Record<string,Reputation>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);
  const [latitude,setLatitude] = useState<number|null>(null);
  const [longitude,setLongitude] = useState<number|null>(null);
  const [radius,setRadius] = useState(25000);
  const [locating,setLocating] = useState(false);
  const [locationError,setLocationError] = useState('');
  const [address,setAddress] = useState('');
  const [geocoding,setGeocoding] = useState(false);
  const [geocodeError,setGeocodeError] = useState('');
  const [candidates,setCandidates] = useState<Array<{place_id:string;formatted_address:string;latitude:number;longitude:number}>>([]);

  const search = useCallback(async (event?: FormEvent) => {
    event?.preventDefault();
    const minValue = minPrice.trim() ? Number(minPrice) : null;
    const maxValue = maxPrice.trim() ? Number(maxPrice) : null;
    if ((minValue !== null && (!Number.isFinite(minValue) || minValue < 0)) ||
        (maxValue !== null && (!Number.isFinite(maxValue) || maxValue < 0)) ||
        (minValue !== null && maxValue !== null && minValue > maxValue)) {
      setError('Enter valid non-negative prices, with the minimum no higher than the maximum.');
      return;
    }
    setLoading(true); setError('');
    setOffset(0); setHasMore(false);
    const discoveryResponse = await fetch('/api/marketplace/public/discovery', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_query: query.trim() || null, p_category: category || null,
        p_latitude: latitude, p_longitude: longitude, p_radius_meters: radius,
        p_min_price_minor: minPrice.trim() ? Math.round(Number(minPrice) * 100) : null,
        p_max_price_minor: maxPrice.trim() ? Math.round(Number(maxPrice) * 100) : null,
        p_delivery_mode: deliveryMode || null, p_sort_by: sort, p_limit: 30, p_offset: 0
      })
    });
    const discoveryPayload = await discoveryResponse.json() as { data?: Listing[]; error?: string };
    const data = discoveryResponse.ok ? discoveryPayload.data : null;
    if (!discoveryResponse.ok || !data) {
      setError('Marketplace listings could not be loaded. Please try again.');
      setRows([]);
    } else {
      const pageRows = (data ?? []) as Listing[];
      let nextRows = pageRows;
      if (availabilityDate && pageRows.length) {
        const availabilityResponse = await fetch('/api/marketplace/public/availability', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_date: availabilityDate, p_service_ids: pageRows.map(row => row.service_id) })
        });
        const availabilityPayload = await availabilityResponse.json() as { data?: Array<{ service_id: string; slots: string[] }> };
        const previewRows = availabilityResponse.ok ? availabilityPayload.data : null;
        if (!availabilityResponse.ok || !previewRows) {
          setError('Availability could not be checked. Please try again.');
          setRows([]);
          setLoading(false);
          setSearched(true);
          return;
        }
        const previews = new Map<string,string[]>(
          (previewRows ?? []).map((item: { service_id: string; slots: string[] }) => [item.service_id, item.slots] as [string,string[]])
        );
        nextRows = pageRows
          .filter(row => previews.has(row.service_id))
          .map(row => ({ ...row, availability_slots: previews.get(row.service_id) ?? [] }));
      }
      setRows(nextRows);
      const professionalIds=[...new Set(nextRows.map(row=>row.professional_id))];
      if(professionalIds.length){
        const reputationResponse=await fetch('/api/marketplace/public/reputations',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({p_professional_profile_ids:professionalIds})
        });
        const reputationPayload=await reputationResponse.json() as {data?:ReputationRow[]};
        const reputationRows=reputationResponse.ok?reputationPayload.data??[]:[];
        const nextReputations:Record<string,Reputation>={};
        for(const item of reputationRows) nextReputations[item.professional_profile_id]={average_rating:Number(item.average_rating),review_count:Number(item.review_count)};
        setReputations(nextReputations);
      } else setReputations({});
      setHasMore(pageRows.length === 30);
    }
    setLoading(false); setSearched(true);
  }, [query, category, deliveryMode, availabilityDate, sort, latitude, longitude, radius, minPrice, maxPrice]);

  async function loadMore() {
    if (loading || !hasMore) return;
    const nextOffset = offset + 30;
    setLoading(true); setError('');
    const discoveryResponse = await fetch('/api/marketplace/public/discovery', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_query: query.trim() || null, p_category: category || null,
        p_latitude: latitude, p_longitude: longitude, p_radius_meters: radius,
        p_min_price_minor: minPrice.trim() ? Math.round(Number(minPrice) * 100) : null,
        p_max_price_minor: maxPrice.trim() ? Math.round(Number(maxPrice) * 100) : null,
        p_delivery_mode: deliveryMode || null, p_sort_by: sort, p_limit: 30, p_offset: nextOffset
      })
    });
    const discoveryPayload = await discoveryResponse.json() as { data?: Listing[] };
    const data = discoveryResponse.ok ? discoveryPayload.data : null;
    if (!discoveryResponse.ok || !data) setError('More listings could not be loaded. Please try again.');
    else {
      const pageRows = (data ?? []) as Listing[];
      let nextRows = pageRows;
      if (availabilityDate && pageRows.length) {
        const availabilityResponse = await fetch('/api/marketplace/public/availability', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_date: availabilityDate, p_service_ids: pageRows.map(row => row.service_id) })
        });
        const availabilityPayload = await availabilityResponse.json() as { data?: Array<{ service_id: string; slots: string[] }> };
        const previewRows = availabilityResponse.ok ? availabilityPayload.data : null;
        if (!availabilityResponse.ok || !previewRows) {
          setError('Availability could not be checked. Please try again.');
          setLoading(false);
          return;
        }
        const previews = new Map<string,string[]>(
          (previewRows ?? []).map((item: { service_id: string; slots: string[] }) => [item.service_id, item.slots] as [string,string[]])
        );
        nextRows = pageRows
          .filter(row => previews.has(row.service_id))
          .map(row => ({ ...row, availability_slots: previews.get(row.service_id) ?? [] }));
      }
      setRows(current => [...current, ...nextRows]);
      const ids=[...new Set(nextRows.map(row=>row.professional_id))];
      if(ids.length){
        const reputationResponse=await fetch('/api/marketplace/public/reputations',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({p_professional_profile_ids:ids})
        });
        const reputationPayload=await reputationResponse.json() as {data?:ReputationRow[]};
        const reputationRows=reputationResponse.ok?reputationPayload.data??[]:[];
        if(reputationRows.length)setReputations(current=>({...current,...Object.fromEntries(reputationRows.map((item:ReputationRow)=>[item.professional_profile_id,{average_rating:Number(item.average_rating),review_count:Number(item.review_count)}]))}));
      }
      setOffset(nextOffset);
      setHasMore(pageRows.length === 30);
    }
    setLoading(false);
  }

  async function findAddress() {
    setGeocodeError(''); setCandidates([]);
    if (address.trim().length < 5) { setGeocodeError('Enter a more complete address.'); return; }
    setGeocoding(true);
    try {
      const response = await fetch('/api/marketplace/geocode', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: address.trim() })
      });
      const payload = await response.json() as { candidates?: Array<{place_id:string;formatted_address:string;latitude:number;longitude:number}>; error?:string };
      if (!response.ok) throw new Error(payload.error || 'Address lookup failed.');
      if (!payload.candidates?.length) { setGeocodeError('No matching Kenyan address was found. Try adding the estate, street or town.'); return; }
      setCandidates(payload.candidates);
    } catch (error) {
      setGeocodeError(error instanceof Error ? error.message : 'Address lookup failed.');
    } finally { setGeocoding(false); }
  }

  function chooseAddress(candidate: {formatted_address:string;latitude:number;longitude:number}) {
    setAddress(candidate.formatted_address);
    setLatitude(candidate.latitude); setLongitude(candidate.longitude);
    setCandidates([]); setLocationError('');
  }

  function useMyLocation() {
    setLocationError('');
    if(!navigator.geolocation){setLocationError('Location access is not supported on this device.');return;}
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      position=>{setLatitude(position.coords.latitude);setLongitude(position.coords.longitude);setLocating(false);},
      geoError=>{setLocationError(geoError.code===1?'Location permission was denied. You can still browse all listings.':'Your location could not be determined. You can still browse all listings.');setLocating(false);},
      {enableHighAccuracy:true,timeout:12000,maximumAge:60000}
    );
  }

  const initialLoad = useRef(false);
  useEffect(() => {
    if (initialLoad.current) return;
    initialLoad.current = true;
    void search();
  }, [search]);

  // Re-run the search when a category chip is tapped or the filters are cleared.
  const [refresh, setRefresh] = useState(0);
  useEffect(() => { if (refresh) void search(); }, [refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  function pickCategory(next: string) { setCategory(next); setRefresh((n) => n + 1); }
  function clearFilters() {
    setQuery(''); setCategory(''); setDeliveryMode(''); setAvailabilityDate(''); setMinPrice(''); setMaxPrice(''); setSort('recommended');
    setLatitude(null); setLongitude(null); setAddress(''); setCandidates([]); setRefresh((n) => n + 1);
  }

  return (
    <div>
      <section className="market-hero rounded-[2rem] border border-line px-5 py-10 sm:px-8 sm:py-14">
        <p className="eyebrow flex items-center gap-2"><Sparkles size={14} /> Lilland independent marketplace</p>
        <div className="mt-3 grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
          <div><h1 className="max-w-2xl text-4xl font-semibold leading-tight sm:text-5xl">Find your next favourite stylist.</h1>
            <p className="mt-3 max-w-xl text-muted">Discover independent beauty professionals, compare services and choose a professional who fits your style.</p></div>
          <p className="text-sm text-muted">Salons and independent professionals, together.</p>
        </div>
        <form onSubmit={search} className="mt-8 grid gap-3 rounded-2xl border border-line bg-card p-3 shadow-lifted sm:grid-cols-[1fr_190px_auto]">
          <label className="flex items-center gap-3 px-2"><Search size={18} className="shrink-0 text-muted" /><span className="sr-only">Search professionals or services</span>
            <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Braids, barber, nails, stylist…" className="w-full bg-transparent py-2 text-sm outline-none" /></label>
          <label className="sr-only" htmlFor="market-category">Category</label>
          <select id="market-category" value={category} onChange={e=>setCategory(e.target.value)} className="field">
            <option value="">All categories</option><option value="hair">Hair</option><option value="barber">Barber</option><option value="nails">Nails</option><option value="makeup">Makeup</option><option value="beauty">Beauty</option>
          </select>
          <button className="btn inline-flex items-center justify-center gap-2" disabled={loading}>{loading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />} Search</button>
          <details className="sm:col-span-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-brand">More filters and location</summary>
          <div className="grid w-full gap-2 pt-2 sm:grid-cols-3">
            <label className="text-xs text-muted">Delivery mode<select value={deliveryMode} onChange={e=>setDeliveryMode(e.target.value)} className="field mt-1"><option value="">All delivery modes</option><option value="studio">Studio / meeting point</option><option value="mobile">Mobile / at your location</option></select></label>
            <label className="text-xs text-muted">Available on<input type="date" value={availabilityDate} onChange={e=>setAvailabilityDate(e.target.value)} className="field mt-1" /><span className="mt-1 block text-[11px] text-muted">Only show services with at least one bookable slot that day.</span></label>
            <label className="text-xs text-muted">Minimum price (KES)<input inputMode="numeric" type="number" min="0" value={minPrice} onChange={e=>setMinPrice(e.target.value)} placeholder="No minimum" className="field mt-1" /></label>
            <label className="text-xs text-muted">Maximum price (KES)<input inputMode="numeric" type="number" min="0" value={maxPrice} onChange={e=>setMaxPrice(e.target.value)} placeholder="No maximum" className="field mt-1" /></label>
            <label className="text-xs text-muted">Sort results<select value={sort} onChange={e=>setSort(e.target.value as typeof sort)} className="field mt-1"><option value="recommended">Recommended (match + proximity)</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option><option value="experience">Most experience</option></select><span className="mt-1 block text-[11px] text-muted">Price ordering groups currencies separately so unlike currencies are not compared.</span></label>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-3">
            <button type="button" onClick={useMyLocation} disabled={locating} className="btn-ghost inline-flex items-center gap-2 text-sm"><MapPin size={15}/>{locating?'Finding location…':latitude!==null?'Location set':'Use my location'}</button>
            <label className="text-sm text-muted">Search radius
              <select className="field ml-2 inline-block w-auto py-2" value={radius} onChange={e=>setRadius(Number(e.target.value))}>
                <option value={5000}>5 km</option><option value={10000}>10 km</option><option value={25000}>25 km</option><option value={50000}>50 km</option><option value={100000}>100 km</option>
              </select>
            </label>
            {latitude!==null&&longitude!==null&&<span className="text-xs text-muted">Searching within {radius/1000} km of your selected location.</span>}
            <div className="grid w-full gap-2 sm:grid-cols-[1fr_auto]">
              <label className="sr-only" htmlFor="market-address">Search by address</label>
              <input id="market-address" value={address} onChange={e=>setAddress(e.target.value)} placeholder="Or enter an estate, street or town in Kenya" className="field" />
              <button type="button" onClick={findAddress} disabled={geocoding} className="btn-ghost text-sm">{geocoding?'Finding address…':'Find address'}</button>
            </div>
            {geocodeError&&<p role="alert" className="text-xs text-danger sm:col-span-3">{geocodeError}</p>}
            {candidates.length>0&&<div className="grid w-full gap-2 sm:col-span-3">
              <p className="text-xs font-medium text-muted">Choose the correct location</p>
              {candidates.map(candidate=><button key={candidate.place_id} type="button" onClick={()=>chooseAddress(candidate)} className="rounded-xl border border-line p-3 text-left text-sm hover:border-brand">{candidate.formatted_address}</button>)}
            </div>}
            {locationError&&<span role="alert" className="text-xs text-danger">{locationError}</span>}
          </div>
          </details>
        </form>
        <div role="group" aria-label="Quick categories" className="mt-4 flex flex-wrap gap-2">
          {[['', 'Everything'], ['hair', 'Hair'], ['barber', 'Barber'], ['nails', 'Nails'], ['makeup', 'Makeup'], ['beauty', 'Beauty']].map(([v, l]) => (
            <button key={l} type="button" aria-pressed={category === v} onClick={() => pickCategory(v)} disabled={loading} className="min-h-11 rounded-full border border-line bg-card px-5 text-sm font-medium transition hover:-translate-y-0.5 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-ink-fg">{l}</button>
          ))}
        </div>
      </section>

      <section className="py-10">
        <div className="mb-5 flex items-end justify-between gap-3"><div><p className="eyebrow">Explore professionals</p><h2 className="mt-1 text-2xl font-semibold">Recommended services</h2><p className="mt-1 text-xs text-muted">Recommendations prioritize service relevance, then proximity when you share a location.</p></div><span className="text-sm text-muted">{rows.length} {rows.length === 1 ? 'service' : 'services'}</span></div>
        {error && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger">{error}</p>}
        {loading ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1,2,3].map(n=><div key={n} className="skeleton h-64" />)}</div> :
          rows.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((row,index)=><article key={row.service_id} className="card card-hover animate-rise flex flex-col" style={{animationDelay:`${Math.min(index,8)*70}ms`}}>
              <div className="flex items-start justify-between gap-3"><span className="rounded-full bg-champagne px-3 py-1 text-xs font-medium capitalize text-brand">{row.service_category || 'Beauty service'}</span><span className="text-xs text-muted">{row.duration_minutes} min</span></div>
              <h3 className="mt-4 text-xl font-semibold">{row.service_name}</h3>
              {row.service_description && <p className="mt-2 line-clamp-2 text-sm text-muted">{row.service_description}</p>}
              <div className="mt-3 flex flex-wrap gap-1.5">{row.delivery_modes?.map(mode=><span key={mode} className="rounded-full border border-line px-2.5 py-1 text-[11px] capitalize text-muted">{mode === 'studio' ? 'Studio / meeting point' : 'Mobile service'}</span>)}</div>
              {availabilityDate && row.availability_slots?.length ? <div className="mt-4 rounded-xl bg-champagne/40 p-3">
                <p className="text-xs font-medium text-muted">Next available on {availabilityDate}</p>
                <div className="mt-2 flex flex-wrap gap-2">{row.availability_slots.map(value=><span key={value} className="rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs font-medium">{new Intl.DateTimeFormat('en-KE',{hour:'numeric',minute:'2-digit',timeZone:row.timezone}).format(new Date(value))}</span>)}</div>
                <p className="mt-2 text-[11px] text-muted">Up to three preview times. Availability is rechecked when you reserve.</p>
              </div> : null}
              <div className="mt-5 border-t border-line pt-4">
                <p className="flex items-center gap-3 font-medium"><span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-champagne font-display text-brand">{row.professional_name.slice(0,1).toUpperCase()}</span>{row.professional_name}</p>
                {row.headline && <p className="mt-1 text-sm text-muted">{row.headline}</p>}
                {reputations[row.professional_id] ? <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand">★ {reputations[row.professional_id].average_rating.toFixed(2)} <span className="font-normal text-muted">· {reputations[row.professional_id].review_count} verified customer{reputations[row.professional_id].review_count===1?'':'s'}</span></p> : <p className="mt-2 text-xs text-muted">No approved verified reviews yet</p>}
                {row.years_experience ? <p className="mt-2 text-xs text-muted">{row.years_experience}+ years' experience</p> : null}
              </div>
              <div className="mt-auto flex items-center justify-between gap-3 pt-6"><div><p className="text-xs text-muted">From</p><p className="text-lg font-semibold text-brand">{money(row.promotional_price_minor ?? row.price_minor, row.currency_code)}</p></div>
                <Link href={`/marketplace/professionals/${row.professional_id}?service=${row.service_id}${availabilityDate ? `&date=${availabilityDate}` : ""}#book`} className="btn-ghost inline-flex items-center gap-2">View & book <ArrowUpRight size={15}/></Link>
              </div>
            </article>)}
          </div> : <div className="card py-12 text-center"><MapPin size={24} className="mx-auto text-muted"/><h3 className="mt-3 text-lg font-semibold">{searched ? 'No matching services yet' : 'No public listings yet'}</h3><p className="mx-auto mt-2 max-w-md text-sm text-muted">{availabilityDate ? `No matching services have a bookable slot on ${availabilityDate}. Try another date or clear the date filter.` : "Independent professionals will appear here after their profiles and services are approved and published."}</p><div className="mt-5 flex flex-wrap justify-center gap-2"><button type="button" onClick={clearFilters} className="btn-ghost">Clear filters</button><Link href="/salon" className="btn">Visit the salon</Link></div></div>
        }
        {!loading && hasMore && <div className="mt-6 text-center"><button type="button" onClick={loadMore} className="btn-ghost">Load more services</button></div>}
      </section>
    </div>
  );
}
