'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function CustomerFeedStatus({id,active}:{id:string;active:boolean}){
 const [enabled,setEnabled]=useState(active);const [busy,setBusy]=useState(false);
 const router=useRouter();const {toast}=useToast();
 async function toggle(){
  setBusy(true);
  const r=await fetch('/api/v1/admin/customer-feed',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,active:!enabled})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not update feed item.','error');return;}
  setEnabled(!enabled);toast(enabled?'Feed item deactivated.':'Feed item activated.');router.refresh();
 }
 return <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={toggle}>{busy?'Saving…':enabled?'Deactivate':'Activate'}</button>;
}
