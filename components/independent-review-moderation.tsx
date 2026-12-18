'use client';

import { useState } from 'react';
import { Check, EyeOff, Loader2, ShieldAlert, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/browser';

type Review={review_id:string;appointment_id:string;professional_profile_id:string;professional_name:string;customer_id:string;rating:number;comment:string|null;created_at:string};

export function IndependentReviewModeration({initial}:{initial:Review[]}){
 const [rows,setRows]=useState(initial);const [busy,setBusy]=useState('');const [error,setError]=useState('');const [notice,setNotice]=useState('');
 async function decide(row:Review,decision:'publish'|'hide'|'reject'){
  setBusy(row.review_id);setError('');setNotice('');
  const db=createClient();
  const {error:rpcError}=await db.rpc('moderate_independent_appointment_review',{p_review_id:row.review_id,p_decision:decision,p_reason:null});
  if(rpcError)setError('The moderation decision could not be saved. Refresh and try again.');
  else{setRows(current=>current.filter(x=>x.review_id!==row.review_id));setNotice(decision==='publish'?'Review published successfully.':decision==='hide'?'Review hidden successfully.':'Review rejected successfully.');}
  setBusy('');
 }
 return <div>
  {error&&<p role="alert" className="mb-4 rounded-xl bg-danger/5 p-3 text-sm text-danger">{error}</p>}
  {notice&&<p role="status" className="mb-4 rounded-xl bg-champagne/50 p-3 text-sm">{notice}</p>}
  {!rows.length?<div className="card py-12 text-center"><ShieldAlert className="mx-auto text-muted"/><h2 className="mt-3 font-semibold">No reviews awaiting moderation</h2><p className="mt-1 text-sm text-muted">New reviews from completed bookings will appear here.</p></div>:
   <ul className="space-y-3">{rows.map(row=><li key={row.review_id} className="card">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{row.professional_name}</p><p className="mt-1 text-sm text-muted">Booking {row.appointment_id.slice(0,8).toUpperCase()} · {new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'}).format(new Date(row.created_at))}</p></div><span className="font-semibold text-brand">{'★'.repeat(row.rating)}{'☆'.repeat(5-row.rating)} · {row.rating}/5</span></div>
    {row.comment&&<p className="mt-4 whitespace-pre-wrap text-sm">{row.comment}</p>}
    <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
     <button type="button" disabled={!!busy} onClick={()=>void decide(row,'publish')} className="btn inline-flex items-center gap-2"><Check size={15}/>Publish</button>
     <button type="button" disabled={!!busy} onClick={()=>void decide(row,'hide')} className="btn-ghost inline-flex items-center gap-2"><EyeOff size={15}/>Hide</button>
     <button type="button" disabled={!!busy} onClick={()=>void decide(row,'reject')} className="btn-ghost inline-flex items-center gap-2 text-danger">{busy===row.review_id?<Loader2 size={15} className="animate-spin"/>:<X size={15}/>}Reject</button>
    </div>
   </li>)}</ul>}
 </div>;
}
