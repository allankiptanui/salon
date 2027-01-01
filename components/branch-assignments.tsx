'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Member = { user_id: string; role: 'manager' | 'receptionist' | 'staff'; profiles?: { full_name?: string | null; email?: string | null } | null };
type Branch = { id: string; name: string; code: string };
type Assignment = { id: string; user_id: string; branch_id: string; active: boolean };

export function BranchAssignments({ members, branches, assignments }: {
  members: Member[]; branches: Branch[]; assignments: Assignment[];
}) {
  const router=useRouter();
  const [userId,setUserId]=useState(members[0]?.user_id ?? '');
  const [branchId,setBranchId]=useState(branches[0]?.id ?? '');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  async function save(user:string,branch:string,active:boolean) {
    setBusy(true);setMessage('');
    try {
      const res=await fetch('/api/v1/admin/branch-assignments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:user,branchId:branch,active})});
      const json=await res.json().catch(()=>({}));
      if(!res.ok) throw new Error(json.error?.message ?? 'Could not update assignment.');
      setMessage('Branch assignment updated.');router.refresh();
    } catch(e) {setMessage(e instanceof Error?e.message:'Could not update assignment.');}
    finally {setBusy(false);}
  }
  const memberName=(id:string)=>{const m=members.find(x=>x.user_id===id);const name=m?.profiles?.full_name || m?.profiles?.email || 'Staff member';const role=m?.role==='staff'?'Stylist':m?.role==='manager'?'Manager':'Receptionist';return name+' · '+role;};
  const branchName=(id:string)=>branches.find(x=>x.id===id)?.name ?? 'Branch';
  return <section className="card space-y-4">
    <div><h2 className="font-semibold">Team branch access</h2><p className="mt-1 text-sm text-muted">Assign stylists, managers, and receptionists to one or more active branches. Access is enforced by the server for branch data and APIs.</p></div>
    {!members.length || !branches.length ? <p className="text-sm text-muted">Add an active team member and at least one active branch to configure assignments.</p> : <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={e=>{e.preventDefault();void save(userId,branchId,true);}}>
      <label className="text-sm">Team member<select className="field mt-1" value={userId} onChange={e=>setUserId(e.target.value)}>{members.map(m=><option key={m.user_id} value={m.user_id}>{m.profiles?.full_name || m.profiles?.email || m.user_id} · {m.role==='staff'?'Stylist':m.role==='manager'?'Manager':'Receptionist'}</option>)}</select></label>
      <label className="text-sm">Branch<select className="field mt-1" value={branchId} onChange={e=>setBranchId(e.target.value)}>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <div className="flex items-end"><button className="btn" disabled={busy}>{busy?'Saving…':'Assign branch'}</button></div>
    </form>}
    {message && <p role="status" className="text-sm text-muted">{message}</p>}
    <div className="space-y-2">
      {assignments.map(a=><div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-fg/10 p-3">
        <div><p className="text-sm font-medium">{memberName(a.user_id)}</p><p className="text-xs text-muted">{branchName(a.branch_id)}</p></div>
        <button className="btn-ghost btn-sm" disabled={busy} onClick={()=>void save(a.user_id,a.branch_id,false)}>Remove access</button>
      </div>)}
      {!assignments.length && <p className="text-sm text-muted">No branch assignments found.</p>}
    </div>
  </section>;
}
