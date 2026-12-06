'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function FollowupActions({id,role,type}:{id:string;role:string;type:string}){
 const [busy,setBusy]=useState(false);const router=useRouter();const {toast}=useToast();
 async function act(action:'ask_stylist'|'ask_manager'|'respond_stylist'|'resolve'){
  const note=window.prompt(action==='ask_stylist'?'What clarification should the stylist provide?':action==='respond_stylist'?'Provide your explanation to the manager:':action==='ask_manager'?'What explanation should the manager provide?':'Summarise the resolution and customer follow-up:');
  if(!note||note.trim().length<4)return;
  setBusy(true);
  const r=await fetch('/api/v1/salon/followups/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,note})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not update follow-up.','error');return;}
  toast('Follow-up updated. Relevant people have been notified.');
  router.refresh();
 }
 return <div className="flex flex-wrap gap-2">
  {role==='staff'&&type==='stylist_decline'&&<button className="btn-ghost btn-sm" disabled={busy} onClick={()=>act('respond_stylist')}>Respond to manager</button>}
  {role==='manager'&&type==='stylist_decline'&&<button className="btn-ghost btn-sm" disabled={busy} onClick={()=>act('ask_stylist')}>Ask stylist</button>}
  {role==='admin'&&<button className="btn-ghost btn-sm" disabled={busy} onClick={()=>act('ask_manager')}>Ask manager</button>}
  <button className="btn-ghost btn-sm" disabled={busy} onClick={()=>act('resolve')}>Resolve</button>
 </div>;
}
