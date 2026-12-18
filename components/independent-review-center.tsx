'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, MessageSquareText, Star } from 'lucide-react';
import { createClient } from '@/lib/supabase/browser';

type EligibleBooking = {
  appointment_id:string; professional_profile_id:string; professional_name:string;
  service_name:string; completed_at:string; can_review:boolean;
};

export function IndependentReviewCenter(){
  const [rows,setRows]=useState<EligibleBooking[]>([]);
  const [ratings,setRatings]=useState<Record<string,number>>({});
  const [comments,setComments]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState('');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');

  const refresh=useCallback(async()=>{
    const db=createClient();
    const {data,error:rpcError}=await db.rpc('get_my_independent_review_eligibility');
    if(rpcError){setError('Completed bookings eligible for review could not be loaded.');}
    else setRows((data??[]) as EligibleBooking[]);
    setLoading(false);
  },[]);
  useEffect(()=>{void refresh();},[refresh]);

  async function submit(booking:EligibleBooking){
    const rating=ratings[booking.appointment_id]??5;
    const comment=comments[booking.appointment_id]?.trim()??'';
    if(comment.length>1200){setError('Keep your review under 1,200 characters.');return;}
    setBusy(booking.appointment_id);setError('');setNotice('');
    const db=createClient();
    const {error:rpcError}=await db.rpc('submit_independent_appointment_review',{
      p_appointment_id:booking.appointment_id,p_rating:rating,p_comment:comment||null
    });
    if(rpcError){setError(rpcError.message.includes('review_already_submitted')?'A review has already been submitted for this booking.':'Your review could not be submitted. Refresh and try again.');}
    else{setNotice('Thank you. Your verified review has been submitted for moderation. It will appear publicly after approval.');await refresh();}
    setBusy('');
  }

  if(loading)return <div className="card mb-6 flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin"/>Checking completed bookings for review eligibility…</div>;
  if(!rows.length)return null;
  return <section className="card mb-6">
    <div className="flex items-center gap-2"><MessageSquareText size={18}/><h2 className="text-lg font-semibold">Your verified reviews</h2></div>
    <p className="mt-1 text-sm text-muted">You can review a professional only after a completed booking. Each booking can receive one review.</p>
    {error&&<p role="alert" className="mt-3 rounded-xl bg-danger/5 p-3 text-sm text-danger">{error}</p>}
    {notice&&<p role="status" className="mt-3 rounded-xl bg-champagne/50 p-3 text-sm">{notice}</p>}
    <ul className="mt-4 space-y-3">{rows.map(row=><li key={row.appointment_id} className="rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-medium">{row.professional_name}</p><p className="text-sm text-muted">{row.service_name} · {new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeZone:'Africa/Nairobi'}).format(new Date(row.completed_at))}</p></div>
        {row.can_review?<span className="text-xs text-success">Eligible to review</span>:<span className="inline-flex items-center gap-1 text-xs text-muted"><CheckCircle2 size={14}/>Submitted · pending moderation</span>}
      </div>
      {row.can_review&&<div className="mt-4 grid gap-3 sm:grid-cols-[150px_1fr_auto] sm:items-end">
        <label className="text-xs text-muted">Your rating<select className="field mt-1" value={ratings[row.appointment_id]??5} onChange={e=>setRatings(s=>({...s,[row.appointment_id]:Number(e.target.value)}))}><option value={5}>5 · Excellent</option><option value={4}>4 · Good</option><option value={3}>3 · Average</option><option value={2}>2 · Below expectations</option><option value={1}>1 · Poor</option></select></label>
        <label className="text-xs text-muted">Share your experience (optional)<textarea className="field mt-1 min-h-10" maxLength={1200} value={comments[row.appointment_id]??''} onChange={e=>setComments(s=>({...s,[row.appointment_id]:e.target.value}))} placeholder="Describe the service you received…"/></label>
        <button type="button" onClick={()=>void submit(row)} disabled={busy===row.appointment_id} className="btn inline-flex items-center justify-center gap-2">{busy===row.appointment_id?<Loader2 size={15} className="animate-spin"/>:<Star size={15}/>}Submit review</button>
      </div>}
    </li>)}</ul>
  </section>;
}
