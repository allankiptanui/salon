'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { kes } from '@/lib/salon/format';

type Request={id:string;amount:number;category:string;note:string;created_at:string;requester_name:string};
type DrawerRequest={id:string;opening_float:number;requester_name:string;created_at:string};
export function CashExpenseApprovals({requests,drawerRequests=[]}:{requests:Request[];drawerRequests?:DrawerRequest[]}) {
 const router=useRouter();const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 async function decide(id:string,approved:boolean,action:'decide_expense'|'decide_open'='decide_expense') {
  setBusy(true);setMessage('');
  try {const r=await fetch('/api/v1/salon/cash',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,requestId:id,approved,note:approved?'Manager approved request':'Manager rejected request'})});
   const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error?.message??'Could not decide expense.');
   setMessage(action==='decide_open'?(approved?'Drawer opening approved.':'Drawer opening rejected.'):(approved?'Expense approved and entered in the cash ledger.':'Expense rejected.'));router.refresh();
  } catch(e){setMessage(e instanceof Error?e.message:'Could not decide expense.');}finally{setBusy(false);}
 }
 if(!requests.length&&!drawerRequests.length)return null;
 return <div className="space-y-4">{drawerRequests.length>0&&<section className="card space-y-3"><div><h2 className="font-semibold">Cash drawer opening requests</h2><p className="text-sm text-muted">A receptionist cannot open a drawer until a manager authorises the shift.</p></div>{drawerRequests.map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3"><div><p className="font-medium">Opening float · {kes(r.opening_float)}</p><p className="text-xs text-muted">{r.requester_name}</p></div><div className="flex gap-2"><button className="btn btn-sm" disabled={busy} onClick={()=>void decide(r.id,true,'decide_open')}>Approve opening</button><button className="btn-ghost btn-sm" disabled={busy} onClick={()=>void decide(r.id,false,'decide_open')}>Reject</button></div></div>)}</section>}{requests.length>0&&<section className="card space-y-3"><div><h2 className="font-semibold">Expenses awaiting manager approval</h2><p className="text-sm text-muted">Above-limit receptionist expenses are not entered into the drawer until approved.</p></div>
  {requests.map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3"><div><p className="font-medium">{r.category} · {kes(r.amount)}</p><p className="text-xs text-muted">{r.requester_name} · {r.note}</p></div><div className="flex gap-2"><button className="btn btn-sm" disabled={busy} onClick={()=>void decide(r.id,true)}>Approve</button><button className="btn-ghost btn-sm" disabled={busy} onClick={()=>void decide(r.id,false)}>Reject</button></div></div>)}
 </section>}{message&&<p role="status" className="text-sm text-muted">{message}</p>}</div>;
}
