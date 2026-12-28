'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Approval={id:string;action_type:string;target_type:string;target_id:string;requested_by:string;requester_name:string;status:string;reason:string;payload:Record<string,unknown>;decision_note:string|null;created_at:string};
export function ApprovalsManager({approvals,canDecide}:{approvals:Approval[];canDecide:boolean}){
 const router=useRouter();const [busy,setBusy]=useState(false);const [note,setNote]=useState('');const [message,setMessage]=useState('');
 async function decide(id:string,approve:boolean){
  setBusy(true);setMessage('');
  try{
   const res=await fetch('/api/v1/admin/approvals',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,approve,note})});
   const json=await res.json().catch(()=>({}));
   if(!res.ok)throw new Error(json.error?.message??'Could not record decision.');
   setMessage(approve?'Approval accepted. Policy changes are now active.':'Request rejected.');
   setNote('');router.refresh();
  }catch(e){setMessage(e instanceof Error?e.message:'Could not record decision.');}
  finally{setBusy(false);}
 }
 return <div className="space-y-4">
  {message&&<p role="status" className="text-sm text-muted">{message}</p>}
  {!approvals.length?<p className="card text-sm text-muted">No approval requests found.</p>:approvals.map(a=><article className="card space-y-3" key={a.id}>
   <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-semibold">{a.action_type.replaceAll('_',' ')}</p><p className="text-xs text-muted">Requested by {a.requester_name} · {new Date(a.created_at).toLocaleString('en-KE')}</p></div><span className="rounded-full bg-fg/5 px-3 py-1 text-xs">{a.status}</span></div>
   <p className="text-sm">{a.reason}</p>
   {a.action_type==='financial_policy'&&<div className="grid grid-cols-2 gap-3 rounded-lg bg-fg/5 p-3 text-sm"><p>Deposit: <strong>{String(a.payload.deposit_percent)}%</strong></p><p>Payment hold: <strong>{String(a.payload.payment_hold_minutes)} minutes</strong></p></div>}
   {a.action_type==='branch_deactivation'&&<p className="rounded-lg bg-fg/5 p-3 text-sm">Branch: <strong>{String(a.payload.branch_name??a.target_id)}</strong></p>}
   {a.decision_note&&<p className="text-sm text-muted">Decision note: {a.decision_note}</p>}
   {canDecide&&a.status==='pending'&&<div className="space-y-2 border-t border-fg/10 pt-3"><label className="block text-sm">Decision note (optional)<textarea className="field mt-1 min-h-16" maxLength={1000} value={note} onChange={e=>setNote(e.target.value)} /></label><div className="flex flex-wrap gap-2"><button className="btn" disabled={busy} onClick={()=>void decide(a.id,true)}>Approve</button><button className="btn-ghost text-danger" disabled={busy} onClick={()=>void decide(a.id,false)}>Reject</button></div></div>}
  </article>)}
 </div>;
}
