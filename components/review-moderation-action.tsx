'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function ReviewModerationAction({id,status}:{id:string;status:'published'|'hidden'}){
 const [busy,setBusy]=useState(false);const router=useRouter();const {toast}=useToast();
 async function run(){
  setBusy(true);const r=await fetch('/api/v1/salon/reviews',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,status})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not moderate review.','error');return;}
  toast(status==='published'?'Review published.':'Review hidden.');router.refresh();
 }
 return <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={run}>{busy?'Saving…':status==='published'?'Publish':'Hide'}</button>;
}
