'use client';

import {useState} from 'react';
import {useRouter} from 'next/navigation';

type Staff={user_id:string;name:string};
type Branch={id:string;name:string};
type Transfer={
  id:string;staff_id:string;effective_date:string;reason:string;status:string;review_note:string|null;
  staff_profiles?:{profiles?:{full_name?:string;email?:string}|null}|null;
  source?:{name?:string}|null;target?:{name?:string}|null;
};

export function StaffTransferRequestForm({staff,branches,sourceBranchId}:{staff:Staff[];branches:Branch[];sourceBranchId:string}){
  const router=useRouter();
  const [staffId,setStaffId]=useState(staff[0]?.user_id??'');
  const [targetBranchId,setTargetBranchId]=useState(branches.find(x=>x.id!==sourceBranchId)?.id??'');
  const [effectiveDate,setEffectiveDate]=useState('');
  const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  async function submit(e:React.FormEvent){
    e.preventDefault();setBusy(true);setMessage('');
    try{
      const res=await fetch('/api/v1/salon/staff-transfers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({staffId,sourceBranchId,targetBranchId,effectiveDate,reason})});
      const json=await res.json().catch(()=>({}));
      if(!res.ok)throw new Error(json.error?.message??'Could not submit transfer request.');
      setMessage('Transfer request submitted for admin approval.');setReason('');router.refresh();
    }catch(error){setMessage(error instanceof Error?error.message:'Could not submit transfer request.');}
    finally{setBusy(false);}
  }
  if(!staff.length||branches.filter(x=>x.id!==sourceBranchId).length===0)return <p className="text-sm text-muted">A transfer request requires an active stylist and at least one other active branch.</p>;
  return <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
    <label className="text-sm">Stylist<select className="field mt-1" value={staffId} onChange={e=>setStaffId(e.target.value)}>{staff.map(x=><option key={x.user_id} value={x.user_id}>{x.name}</option>)}</select></label>
    <label className="text-sm">Destination branch<select className="field mt-1" value={targetBranchId} onChange={e=>setTargetBranchId(e.target.value)}>{branches.filter(x=>x.id!==sourceBranchId).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label className="text-sm">Effective date<input className="field mt-1" type="date" required min={new Date().toLocaleDateString('en-CA')} value={effectiveDate} onChange={e=>setEffectiveDate(e.target.value)}/></label>
    <label className="text-sm sm:col-span-2">Business reason<textarea className="field mt-1 min-h-24" required minLength={8} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explain the operational reason for this transfer."/></label>
    <div className="sm:col-span-2 flex flex-wrap items-center gap-3"><button className="btn" disabled={busy||!staffId||!targetBranchId}>{busy?'Submitting…':'Request permanent transfer'}</button>{message&&<p role="status" className="text-sm text-muted">{message}</p>}</div>
    <p className="text-xs text-muted sm:col-span-2">This request does not move the stylist immediately. Admin approval is required. Future active appointments and unresolved time off must be cleared first.</p>
  </form>;
}

export function StaffTransferReview({requests}:{requests:Transfer[]}){
  const router=useRouter();
  const [busyId,setBusyId]=useState('');
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [message,setMessage]=useState('');
  async function decide(id:string,decision:'approved'|'rejected'){
    setBusyId(id);setMessage('');
    try{
      const res=await fetch('/api/v1/salon/staff-transfers',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:id,decision,note:notes[id]??''})});
      const json=await res.json().catch(()=>({}));
      if(!res.ok)throw new Error(json.error?.message??'Could not review transfer.');
      setMessage(decision==='approved'?'Transfer approved and staff branch updated.':'Transfer rejected.');
      router.refresh();
    }catch(error){setMessage(error instanceof Error?error.message:'Could not review transfer.');}
    finally{setBusyId('');}
  }
  return <div className="space-y-3">
    {message&&<p role="status" className="text-sm text-muted">{message}</p>}
    {!requests.length?<p className="card text-sm text-muted">No staff transfer requests have been submitted.</p>:requests.map(r=><article key={r.id} className="card space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-semibold">{r.staff_profiles?.profiles?.full_name??r.staff_profiles?.profiles?.email??'Stylist'}</h2><p className="text-sm text-muted">{r.source?.name??'Source branch'} → {r.target?.name??'Destination branch'}</p></div><span className="rounded-full bg-fg/5 px-2 py-1 text-xs">{r.status.replaceAll('_',' ')}</span></div>
      <p className="text-sm">Effective date: <strong>{new Date(r.effective_date+'T12:00:00').toLocaleDateString('en-KE')}</strong></p>
      <p className="whitespace-pre-wrap text-sm">{r.reason}</p>
      {r.review_note&&<p className="text-sm text-muted">Review note: {r.review_note}</p>}
      {r.status==='pending'&&<div className="space-y-2"><label className="block text-sm">Decision note<textarea className="field mt-1 min-h-20" maxLength={1000} value={notes[r.id]??''} onChange={e=>setNotes(old=>({...old,[r.id]:e.target.value}))} placeholder="Optional note. Explain any prerequisites or rejection reason."/></label><div className="flex flex-wrap gap-2"><button className="btn" disabled={!!busyId} onClick={()=>void decide(r.id,'approved')}>{busyId===r.id?'Saving…':'Approve transfer'}</button><button className="btn-ghost" disabled={!!busyId} onClick={()=>void decide(r.id,'rejected')}>Reject</button></div></div>}
    </article>)}
  </div>;
}
