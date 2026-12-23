'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Branch={id:string;name:string;active:boolean};
export function GlobalAccountControls({userId,role,globalSuspended,canGlobalSuspend,branches=[],showGlobalControls=true,showBranchAccess=true}:{userId:string;role:string;globalSuspended:boolean;canGlobalSuspend:boolean;branches?:Branch[];showGlobalControls?:boolean;showBranchAccess?:boolean}) {
 const router=useRouter();const [reason,setReason]=useState('');const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 async function globalChange(suspended:boolean) {
  if(suspended&&reason.trim().length<12){setMessage('Enter a reason of at least twelve characters.');return;}
  setBusy(true);setMessage('');
  try{const r=await fetch('/api/platform-owner/global-suspension',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId,suspended,reason:reason.trim()||'Owner restored account access'})});
   const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error?.message??'Could not update global account access.');
   setReason('');setMessage(suspended?'Account globally suspended.':'Global account suspension lifted.');router.refresh();
  }catch(e){setMessage(e instanceof Error?e.message:'Could not update global account access.');}finally{setBusy(false);}
 }
 async function branchChange(branchId:string,active:boolean) {
  setBusy(true);setMessage('');
  try{const r=await fetch('/api/v1/admin/branch-access',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId,branchId,active})});
   const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error?.message??'Could not update branch access.');
   setMessage('Branch access updated.');router.refresh();
  }catch(e){setMessage(e instanceof Error?e.message:'Could not update branch access.');}finally{setBusy(false);}
 }
 const supportsBranch=role==='manager'||role==='receptionist';
 return <div className="mt-2 space-y-2">
  {showBranchAccess&&supportsBranch&&branches.length>0&&<details><summary className="cursor-pointer text-xs text-muted">Branch access ({branches.filter(b=>b.active).length} active)</summary><div className="mt-2 flex flex-wrap gap-2">{branches.map(b=><button key={b.id} type="button" disabled={busy} onClick={()=>void branchChange(b.id,!b.active)} className={`rounded-full border px-3 py-1 text-xs ${b.active?'border-ok/40 bg-ok/10':'border-line text-muted'}`}>{b.name}: {b.active?'Active':'Inactive'}</button>)}</div></details>}
  {showGlobalControls&&canGlobalSuspend&&role!=='owner'&&<div className="flex flex-wrap items-end gap-2">
   {!globalSuspended&&<label className="min-w-48 flex-1 text-xs text-muted">Global suspension reason<input className="field mt-1" value={reason} onChange={e=>setReason(e.target.value)} maxLength={1000} placeholder="Reason required for global suspension"/></label>}
   <button type="button" className={globalSuspended?'btn-ghost btn-sm':'btn-ghost btn-sm text-danger'} disabled={busy} onClick={()=>void globalChange(!globalSuspended)}>{globalSuspended?'Restore global account':'Suspend globally'}</button>
  </div>}
  {message&&<p role="status" className="text-xs text-muted">{message}</p>}
 </div>;
}
