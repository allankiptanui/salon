'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {useToast} from '@/components/ui/toast';
export function DiscountRuleToggle({ruleId,active}:{ruleId:string;active:boolean}){
 const [busy,setBusy]=useState(false);const router=useRouter();const {toast}=useToast();
 async function toggle(){
  setBusy(true);const r=await fetch('/api/v1/admin/discount-rules',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({ruleId,active:!active})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not update rule.','error');return;}
  toast(active?'Discount rule deactivated.':'Discount rule activated.');router.refresh();
 }
 return <button className="btn-ghost btn-sm" disabled={busy} onClick={toggle}>{busy?'Saving…':active?'Deactivate':'Activate'}</button>;
}
