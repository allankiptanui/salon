'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';
export function LoyaltySettingsForm({pointsPer100,referralRewardPoints}:{pointsPer100:number;referralRewardPoints:number}){
 const [points,setPoints]=useState(String(pointsPer100));const [reward,setReward]=useState(String(referralRewardPoints));const [busy,setBusy]=useState(false);
 const router=useRouter();const {toast}=useToast();
 async function save(){setBusy(true);const r=await fetch('/api/v1/admin/loyalty-settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({pointsPer100:Number(points),referralRewardPoints:Number(reward)})});const j=await r.json().catch(()=>({}));setBusy(false);if(!r.ok){toast(j.error?.message??'Could not save rewards settings.','error');return;}toast('Loyalty settings updated.');router.refresh();}
 return <section className="card space-y-3"><h2 className="font-semibold">Loyalty and referral rules</h2><label className="block text-sm">Points per KES 100 of completed paid service<input className="field mt-1 max-w-xs" type="number" min="0" max="100" value={points} onChange={e=>setPoints(e.target.value)}/></label><label className="block text-sm">Referral reward points for each qualifying customer<input className="field mt-1 max-w-xs" type="number" min="1" max="10000" value={reward} onChange={e=>setReward(e.target.value)}/></label><p className="text-xs text-muted">Points are earned only when an appointment is completed and fully paid. Referral codes must be claimed before the referred customer completes their first appointment. Both parties receive the configured reward after qualification.</p><button type="button" className="btn" disabled={busy||Number(points)<0||Number(reward)<1} onClick={save}>{busy?'Saving…':'Save rewards rules'}</button></section>;
}
