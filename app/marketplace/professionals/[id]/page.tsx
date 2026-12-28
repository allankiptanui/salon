import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { headers } from 'next/headers';
import { marketplaceClientKey, readMarketplacePublic } from '@/lib/marketplace/public-reads';
import { IndependentBooking } from '@/components/independent-booking';
import { Star, ShieldCheck, Award, CalendarClock } from 'lucide-react';

type Props={params:Promise<{id:string}>;searchParams?:Promise<{service?:string;date?:string;slot?:string}>};
export const dynamic='force-dynamic';

export async function generateMetadata({params}:Props):Promise<Metadata>{
  const {id}=await params;const db=await createClient();
  const result=await readMarketplacePublic(db,'professional-metadata',{p_professional_profile_id:id},marketplaceClientKey(await headers()));
  const data=result.ok?result.data as {display_name?:string;headline?:string}|null:null;
  return {title:data?.display_name??'Independent professional',description:data?.headline??'Independent beauty professional on Lilland.'};
}

function qualificationStatus(status:string, expired:boolean) {
  if (expired) return { label: 'Expired', className: 'border-danger/30 bg-danger/5 text-danger' };
  if (status === 'verified') return { label: 'Verified', className: 'border-success/30 bg-success/10 text-success' };
  if (status === 'pending_review') return { label: 'Verification pending', className: 'border-warning/30 bg-warning/10 text-warning' };
  if (status === 'rejected') return { label: 'Not verified', className: 'border-danger/30 bg-danger/5 text-danger' };
  return { label: 'Self-declared', className: 'border-line bg-surface-muted text-muted' };
}

export default async function ProfessionalPage({params,searchParams}:Props){
  const [{id},query]=await Promise.all([params,searchParams??Promise.resolve({} as {service?:string;date?:string;slot?:string})]);const db=await createClient();
  const result=await readMarketplacePublic(db,'professional-profile',{p_professional_profile_id:id},marketplaceClientKey(await headers()));
  if(!result.ok)notFound();
  const {profile,options,reputation:reputationData}=result.data as {profile:any;options:any;reputation:any};
  if(!profile||!options)notFound();
  const reputation=Array.isArray(reputationData)?reputationData[0]:reputationData;
  const policy=options.booking_policy??{};
  return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
    <a href="/marketplace" className="link text-sm">← Back to marketplace</a>
    <section className="mt-5 overflow-hidden rounded-[2rem] border border-line bg-surface">
      {profile.cover_url ? <div className="h-44 bg-champagne/40 sm:h-64"><img src={profile.cover_url} alt="" className="h-full w-full object-cover" /></div> : <div className="h-24 bg-champagne/40 sm:h-32" />}
      <div className="relative px-5 pb-6 sm:px-9 sm:pb-9">
        <div className="-mt-12 flex flex-wrap items-end gap-4 sm:-mt-16">
          {profile.avatar_url ? <img src={profile.avatar_url} alt={profile.display_name} className="h-24 w-24 rounded-2xl border-4 border-surface bg-surface object-cover sm:h-32 sm:w-32" /> : <div aria-hidden="true" className="flex h-24 w-24 items-center justify-center rounded-2xl border-4 border-surface bg-champagne text-3xl font-semibold text-charcoal sm:h-32 sm:w-32">{profile.display_name.slice(0,1).toUpperCase()}</div>}
          <div className="min-w-0 flex-1 pb-1">
            <p className="eyebrow">Independent professional</p>
            <h1 className="mt-1 text-3xl font-semibold sm:text-4xl">{profile.display_name}</h1>
            {profile.headline&&<p className="mt-2 text-base text-brand sm:text-lg">{profile.headline}</p>}
          </div>
        </div>
        {profile.bio&&<p className="mt-6 max-w-3xl whitespace-pre-line text-muted">{profile.bio}</p>}
        <div className="mt-5 flex flex-wrap gap-2">{(profile.specialties??[]).map((x:string)=><span key={x} className="rounded-full border border-line px-3 py-1 text-xs">{x}</span>)}</div>
        <p className="mt-4 text-sm text-muted">{profile.years_experience?profile.years_experience+' years experience · ':''}{(profile.languages??[]).join(' · ')}</p>
      </div>
    </section>

    {(profile.qualifications??[]).length>0&&<section className="mt-8 rounded-2xl border border-line p-5 sm:p-6">
      <div className="flex items-center gap-2"><Award size={19}/><h2 className="text-xl font-semibold">Qualifications</h2></div>
      <p className="mt-1 text-sm text-muted">Only qualifications the professional has chosen to make public are shown. Verification status is displayed separately.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">{profile.qualifications.map((q:any)=>
        <article key={q.qualification_id} className="rounded-xl border border-line p-4">
          <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="font-semibold">{q.title}</h3>{(()=>{const status=qualificationStatus(q.verification_status,q.is_expired);return <span className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${status.className}`}>{status.label}</span>})()}</div>
          {q.institution&&<p className="mt-1 text-sm text-muted">{q.institution}</p>}
          <p className="mt-2 text-xs text-muted capitalize">{String(q.qualification_type).replaceAll('_',' ')}</p>
          {(q.issued_on||q.expires_on)&&<p className="mt-1 text-xs text-muted">{q.issued_on?'Issued '+q.issued_on:''}{q.issued_on&&q.expires_on?' · ':''}{q.expires_on?'Expires '+q.expires_on:''}</p>}
        </article>
      )}</div>
    </section>}

    <section className="mt-8 rounded-2xl border border-line p-5 sm:p-6">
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

    <section className="mt-8 rounded-2xl border border-line p-5 sm:p-6">
      <div className="flex items-center gap-2"><CalendarClock size={19}/><h2 className="text-xl font-semibold">Booking policies</h2></div>
      <p className="mt-1 text-sm text-muted">Please review these conditions before selecting an appointment.</p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-surface-muted p-3"><dt className="text-xs text-muted">Book in advance</dt><dd className="mt-1 font-medium">Up to {policy.advance_booking_days??60} days</dd></div>
        <div className="rounded-xl bg-surface-muted p-3"><dt className="text-xs text-muted">Minimum notice</dt><dd className="mt-1 font-medium">{policy.minimum_notice_hours??2} hours</dd></div>
        <div className="rounded-xl bg-surface-muted p-3"><dt className="text-xs text-muted">Cancellation notice</dt><dd className="mt-1 font-medium">{policy.cancellation_notice_hours??24} hours</dd></div>
        <div className="rounded-xl bg-surface-muted p-3"><dt className="text-xs text-muted">Rescheduling notice</dt><dd className="mt-1 font-medium">{policy.reschedule_notice_hours??24} hours</dd></div>
      </dl>
      {policy.customer_policy_note&&<p className="mt-4 whitespace-pre-line rounded-xl border border-line p-4 text-sm text-muted">{policy.customer_policy_note}</p>}
    </section>

    {(profile.portfolio??[]).length>0&&<section className="mt-8"><h2 className="text-2xl font-semibold">Portfolio</h2><div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{(profile.portfolio??[]).map((item:any)=><article key={item.portfolio_item_id} className="overflow-hidden rounded-2xl border border-line bg-surface">{item.media_kind==='video'?<video src={`/api/marketplace/portfolio/${item.portfolio_item_id}`} controls className="aspect-video w-full object-cover"/>:<img src={`/api/marketplace/portfolio/${item.portfolio_item_id}`} alt={item.title} loading="lazy" className="aspect-video w-full object-cover"/>}<div className="p-4"><h3 className="font-semibold">{item.title}</h3>{item.description&&<p className="mt-1 text-sm text-muted">{item.description}</p>}</div></article>)}</div></section>}

    <section className="mt-8"><h2 className="text-2xl font-semibold">Where services are offered</h2><div className="mt-3 grid gap-3 sm:grid-cols-2">{(profile.studio_locations??[]).map((l:any,i:number)=><div key={i} className="card"><p className="font-medium">{l.label}</p><p className="text-sm text-muted">{l.region}{l.public_address?' · '+l.public_address:''}</p></div>)}{(profile.mobile_service_areas??[]).map((a:any,i:number)=><div key={i} className="card"><p className="font-medium">Mobile service · {a.region}</p><p className="text-sm text-muted">{a.radius_km? 'Within '+a.radius_km+' km':'Service area'} · Travel fee shown at booking</p></div>)}</div></section>
    <IndependentBooking options={options} initialServiceId={query.service} initialDate={query.date} initialSlot={query.slot}/>
  </main>;
}
