'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Branch={id:string;name:string};
type Limit={id:string;branch_id:string;category:string;limit_amount:number;active:boolean};
export function CashExpenseLimits({branch,limits}:{branch:Branch;limits:Limit[]}) {
 const router=useRouter();const [category,setCategory]=useState('Supplies');const [amount,setAmount]=useState('');const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 async function save(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setMessage('');
  try{const r=await fetch('/api/v1/admin/cash-limits',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({branchId:branch.id,category,limitAmount:Number(amount),active:true})});
   const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error?.message??'Could not save limit.');
   setMessage('Expense limit saved.');setAmount('');router.refresh();
  }catch(e){setMessage(e instanceof Error?e.message:'Could not save limit.');}finally{setBusy(false);}
 }
 return <section className="card space-y-3"><div><h2 className="font-semibold">Expense approval limits · {branch.name}</h2><p className="text-sm text-muted">Set the maximum a receptionist can spend without manager approval for each expense category. Manager-entered expenses are treated as manager-authorised.</p></div>
  {limits.map(l=><p key={l.id} className="text-sm">{l.category}: <strong>KES {l.limit_amount.toLocaleString()}</strong> {l.active?'· Active':'· Inactive'}</p>)}
  <form onSubmit={save} className="grid gap-2 sm:grid-cols-3"><label className="text-sm">Category<input className="field mt-1" value={category} onChange={e=>setCategory(e.target.value)} maxLength={80} required/></label><label className="text-sm">Limit (KES)<input className="field mt-1" type="number" min="0" max="10000000" value={amount} onChange={e=>setAmount(e.target.value)} required/></label><div className="flex items-end"><button className="btn" disabled={busy}>{busy?'Saving…':'Save limit'}</button></div></form>
  {message&&<p role="status" className="text-sm text-muted">{message}</p>}
 </section>;
}
