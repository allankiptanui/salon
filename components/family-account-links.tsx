'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Member={id:string;name:string};
type Incoming={id:string;requester_name:string;created_at:string};

export function FamilyAccountLinks({members,incoming}:{members:Member[];incoming:Incoming[]}) {
 const router=useRouter();
 const [emails,setEmails]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 async function requestLink(memberId:string) {
  setBusy(true);setMessage('');
  try {
   const response=await fetch('/api/v1/me/family/link',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({familyMemberId:memberId,targetEmail:emails[memberId]??''})});
   const body=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(body.error?.message??'Could not submit the link request.');
   setMessage('If the account is eligible, a verification request has been sent.');
   setEmails(v=>({...v,[memberId]:''}));
  } catch(e) {setMessage(e instanceof Error?e.message:'Could not submit the link request.');}
  finally {setBusy(false);}
 }
 async function respond(requestId:string,accept:boolean) {
  setBusy(true);setMessage('');
  try {
   const response=await fetch('/api/v1/me/family/link/respond',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId,accept})});
   const body=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(body.error?.message??'Could not update the link request.');
   setMessage(accept?'Account link verified.':'Link request declined.');
   router.refresh();
  } catch(e) {setMessage(e instanceof Error?e.message:'Could not update the link request.');}
  finally {setBusy(false);}
 }
 return <section className="card space-y-4">
  <div><h2 className="font-semibold">Verified account links</h2><p className="mt-1 text-sm text-muted">Link a saved dependant to an existing customer account only after that customer accepts. The system does not reveal whether an email belongs to an account.</p></div>
  {members.map(m=><div key={m.id} className="grid gap-2 border-t border-line pt-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
   <p className="text-sm font-medium">{m.name}</p>
   <label className="text-sm">Existing customer email<input className="field mt-1" type="email" value={emails[m.id]??''} onChange={e=>setEmails(v=>({...v,[m.id]:e.target.value}))} placeholder="customer@example.com"/></label>
   <button className="btn-ghost btn-sm" disabled={busy||!(emails[m.id]??'').trim()} onClick={()=>void requestLink(m.id)}>Request link</button>
  </div>)}
  {incoming.length>0&&<div className="space-y-2 border-t border-line pt-3"><h3 className="text-sm font-semibold">Requests to link your account</h3>{incoming.map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3"><p className="text-sm">{r.requester_name} wants to link a dependant profile to your account.</p><div className="flex gap-2"><button className="btn btn-sm" disabled={busy} onClick={()=>void respond(r.id,true)}>Accept</button><button className="btn-ghost btn-sm" disabled={busy} onClick={()=>void respond(r.id,false)}>Decline</button></div></div>)}</div>}
  {message&&<p role="status" className="text-sm text-muted">{message}</p>}
 </section>;
}
