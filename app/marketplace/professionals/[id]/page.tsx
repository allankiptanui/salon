import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { IndependentBooking } from '@/components/independent-booking';
import { Star, ShieldCheck } from 'lucide-react';

type Props={params:Promise<{id:string}>};
export const dynamic='force-dynamic';

export async function generateMetadata({params}:Props):Promise<Metadata>{
  const {id}=await params;const db=await createClient();
  const {data}=await db.rpc('get_independent_professional_public_profile',{p_professional_profile_id:id});
  return {title:data?.display_name??'Independent professional',description:data?.headline??'Independent beauty professional on Lilland.'};
}

export default async function ProfessionalPage({params}:Props){
  const {id}=await params;const db=await createClient();
  const [{data:profile},{data:options},{data:reputationData}]=await Promise.all([
    db.rpc('get_independent_professional_public_profile',{p_professional_profile_id:id}),
    db.rpc('get_independent_professional_booking_options',{p_professional_profile_id:id}),
    db.rpc('get_independent_professional_reputation',{p_professional_profile_id:id})
  ]);
  if(!profile||!options)notFound();
  const reputation=Array.isArray(reputationData)?reputationData[0]:reputationData;
  return <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
    <a href="/marketplace" className="link text-sm">← Back to marketplace</a>
    <section className="mt-5 rounded-[2rem] border border-line bg-champagne/35 p-6 sm:p-10">
      <p className="eyebrow">Independent professional</p><h1 className="mt-2 text-4xl font-semibold">{profile.display_name}</h1>
      {profile.headline&&<p className="mt-2 text-lg text-brand">{profile.headline}</p>}
      {profile.bio&&<p className="mt-5 max-w-3xl text-muted">{profile.bio}</p>}
      <div className="mt-5 flex flex-wrap gap-2">{(profile.specialties??[]).map((x:string)=><span key={x} className="rounded-full border border-line px-3 py-1 text-xs">{x}</span>)}</div>
      <p className="mt-4 text-sm text-muted">{profile.years_experience?profile.years_experience+' years experience · ':''}{(profile.languages??[]).join(' · ')}</p>
    </section>
    <section className="mt-8 rounded-2xl border border-line p-5">
      <div className="flex items-center gap-2"><ShieldCheck size={18}/><h2 className="text-xl font-semibold">Verified customer reputation</h2></div>
      {reputation?.review_count>0?<div className="mt-3">
        <div className="flex flex-wrap items-center gap-3"><span className="text-3xl font-semibold">{Number(reputation.average_rating).toFixed(2)}</span><span className="flex items-center gap-1 text-brand"><Star size={17} fill="currentColor"/><span className="text-sm">Verified rating</span></span><span className="text-sm text-muted">Based on {reputation.review_count} distinct verified customer{reputation.review_count===1?'':'s'}</span></div>
        <ul className="mt-4 divide-y divide-line">{(reputation.reviews??[]).map((review:any,index:number)=><li key={index} className="py-3">
          <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{'★'.repeat(review.rating)}{'☆'.repeat(5-review.rating)}</span><span className="text-xs text-muted">{review.service_name} · {new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeZone:'Africa/Nairobi'}).format(new Date(review.created_at))}</span><span className="rounded-full bg-success/10 px-2 py-0.5 text-[11px] text-success">Verified booking</span></div>
          {review.comment&&<p className="mt-2 text-sm text-muted">{review.comment}</p>}
        </li>)}</ul>
      </div>:<p className="mt-2 text-sm text-muted">No approved verified reviews yet. Ratings appear after completed bookings and moderation.</p>}
    </section>
    <section className="mt-8"><h2 className="text-2xl font-semibold">Services</h2><div className="mt-4 grid gap-3 sm:grid-cols-2">{(profile.services??[]).map((s:any)=><article key={s.service_id} className="card"><h3 className="font-semibold">{s.name}</h3><p className="mt-1 text-sm text-muted">{s.description}</p><p className="mt-3 text-sm">{s.duration_minutes} min · {s.currency_code} {((s.promotional_price_minor??s.price_minor)/100).toLocaleString('en-KE')}</p></article>)}</div></section>
    {(profile.portfolio??[]).length>0&&<section className="mt-8"><h2 className="text-2xl font-semibold">Portfolio</h2><div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{(profile.portfolio??[]).map((item:any)=><article key={item.portfolio_item_id} className="overflow-hidden rounded-2xl border border-line bg-surface">{item.media_kind==='video'?<video src={`/api/marketplace/portfolio/${item.portfolio_item_id}`} controls className="aspect-video w-full object-cover"/>:<img src={`/api/marketplace/portfolio/${item.portfolio_item_id}`} alt={item.title} loading="lazy" className="aspect-video w-full object-cover"/>}<div className="p-4"><h3 className="font-semibold">{item.title}</h3>{item.description&&<p className="mt-1 text-sm text-muted">{item.description}</p>}</div></article>)}</div></section>}
    <section className="mt-8"><h2 className="text-2xl font-semibold">Where services are offered</h2><div className="mt-3 grid gap-3 sm:grid-cols-2">{(profile.studio_locations??[]).map((l:any,i:number)=><div key={i} className="card"><p className="font-medium">{l.label}</p><p className="text-sm text-muted">{l.region}{l.public_address?' · '+l.public_address:''}</p></div>)}{(profile.mobile_service_areas??[]).map((a:any,i:number)=><div key={i} className="card"><p className="font-medium">Mobile service · {a.region}</p><p className="text-sm text-muted">{a.radius_km? 'Within '+a.radius_km+' km':'Service area'} · Travel fee shown at booking</p></div>)}</div></section>
    <IndependentBooking options={options}/>
  </main>;
}
