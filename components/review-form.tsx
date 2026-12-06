'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function ReviewForm({appointmentId}:{appointmentId:string}){
 const [rating,setRating]=useState('5');const [comment,setComment]=useState('');const [busy,setBusy]=useState(false);const [sent,setSent]=useState(false);
 const {toast}=useToast();const router=useRouter();
 async function submit(){
  setBusy(true);const r=await fetch('/api/v1/salon/reviews',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({appointmentId,rating:Number(rating),comment})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not submit review.','error');return;}
  setSent(true);toast('Review submitted for moderation.');router.refresh();
 }
 if(sent)return <p className="mt-3 text-xs text-muted">Review submitted · awaiting moderation</p>;
 return <div className="mt-3 border-t border-line pt-3"><p className="text-sm font-medium">How was your service?</p><div className="mt-2 flex flex-wrap items-end gap-2"><label className="text-xs text-muted">Rating<select className="field mt-1 !w-24" value={rating} onChange={e=>setRating(e.target.value)}>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} / 5</option>)}</select></label><label className="min-w-48 flex-1 text-xs text-muted">Comment (optional)<input className="field mt-1" value={comment} onChange={e=>setComment(e.target.value)} maxLength={1200} placeholder="Share what went well or what could improve"/></label><button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={submit}>{busy?'Submitting…':'Submit review'}</button></div><p className="mt-1 text-xs text-muted">Only verified completed appointments can be reviewed. Reviews are moderated before appearing in public quality metrics.</p></div>;
}
