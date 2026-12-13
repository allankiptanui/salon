'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { fmtDateTime } from '@/lib/salon/dates';

type Row = {
  id:string; appointment_id:string; branch_id:string; stylist_reason:string;
  customer_status:string; manager_status:string; appointment_start:string|null;
  appointment_status:string; service_name:string; branch_name:string;
  original_staff_name:string; proposed_staff_name:string|null; proposed_staff_id:string|null;
};
type Candidate={id:string;name:string;branchId:string};
type MyAppointment={id:string;starts_at:string;status:string;service_name:string};

export function ReplacementQueue({role,rows,candidates,myAppointments=[]}:{role:'customer'|'staff'|'receptionist'|'manager'|'admin';rows:Row[];candidates:Candidate[];myAppointments?:MyAppointment[]}) {
  const router=useRouter();
  const [selected,setSelected]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState<string|null>(null);
  const [message,setMessage]=useState('');
  const [reasons,setReasons]=useState<Record<string,string>>({});
  async function send(url:string,method:string,payload:unknown) {
    setBusy(url);setMessage('');
    try {
      const response=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const body=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(body.error?.message??'Could not update replacement.');
      setMessage('Replacement workflow updated.');router.refresh();
    } catch(e) {setMessage(e instanceof Error?e.message:'Could not update replacement.');}
    finally {setBusy(null);}
  }
  if(!rows.length&&role!=='staff')return <p className="card text-sm text-muted">No appointment replacement requests are available.</p>;
  return <div className="space-y-3">
    {role==='staff'&&<section className="card space-y-3"><h2 className="font-semibold">Request a replacement</h2><p className="text-sm text-muted">Explain why you cannot provide an upcoming service. Do not cancel the appointment; it remains active while reception obtains customer consent.</p>
      {myAppointments.length?myAppointments.map(a=><div key={a.id} className="border-t border-line pt-3"><p className="text-sm font-medium">{a.service_name} · {fmtDateTime(a.starts_at)}</p>
        <label className="mt-2 block text-sm">Reason<textarea className="field mt-1 min-h-16" value={reasons[a.id]??''} maxLength={1000} onChange={e=>setReasons(v=>({...v,[a.id]:e.target.value}))} placeholder="Explain why you cannot provide this service"/></label>
        <button className="btn-ghost btn-sm mt-2" disabled={busy!==null||(reasons[a.id]??'').trim().length<8} onClick={()=>void send('/api/v1/salon/appointments/'+a.id+'/replacement','POST',{action:'decline',reason:reasons[a.id]})}>Submit request</button>
      </div>):<p className="text-sm text-muted">No upcoming appointments are assigned to you.</p>}
    </section>}
    {message&&<p role="status" className="text-sm text-muted">{message}</p>}
    {rows.map(r=><article key={r.id} className="card space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h2 className="font-semibold">{r.service_name} · {r.branch_name}</h2>
          <p className="text-sm text-muted">{r.appointment_start?fmtDateTime(r.appointment_start):'Appointment time unavailable'} · {r.appointment_status}</p>
        </div>
        <span className="rounded-full bg-fg/5 px-2 py-1 text-xs">{r.manager_status==='approved'?'Approved':r.manager_status==='rejected'?'Rejected':r.customer_status==='pending'?'Awaiting customer':r.customer_status==='accepted'?'Customer accepted':r.customer_status==='declined'?'Customer declined':'Needs replacement proposal'}</span>
      </div>
      <p className="text-sm">Original stylist: <strong>{r.original_staff_name}</strong>{r.proposed_staff_name?<> · Proposed: <strong>{r.proposed_staff_name}</strong></>:null}</p>
      <p className="text-sm text-muted">Stylist reason: {r.stylist_reason}</p>
      {['receptionist','manager','admin'].includes(role)&&r.manager_status==='pending'&&r.customer_status==='not_requested'&&<div className="flex flex-wrap items-end gap-2">
        <label className="min-w-52 flex-1 text-sm">Qualified replacement candidate<select className="field mt-1" value={selected[r.id]??''} onChange={e=>setSelected(v=>({...v,[r.id]:e.target.value}))}>
          <option value="">Select stylist</option>{candidates.filter(c=>c.branchId===r.branch_id&&c.id!==r.proposed_staff_id).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
        <button className="btn" disabled={!selected[r.id]||busy!==null} onClick={()=>void send('/api/v1/salon/appointments/'+r.appointment_id+'/replacement','POST',{action:'propose',requestId:r.id,staffId:selected[r.id]})}>Send to customer</button>
      </div>}
      {role==='customer'&&r.customer_status==='pending'&&r.manager_status==='pending'&&<div className="flex flex-wrap gap-2">
        <button className="btn" disabled={busy!==null} onClick={()=>void send('/api/v1/salon/appointments/'+r.appointment_id+'/replacement','POST',{action:'respond',requestId:r.id,accept:true})}>Accept replacement</button>
        <button className="btn-ghost" disabled={busy!==null} onClick={()=>void send('/api/v1/salon/appointments/'+r.appointment_id+'/replacement','POST',{action:'respond',requestId:r.id,accept:false})}>Decline</button>
        <p className="basis-full text-xs text-muted">Declining leaves the original appointment unchanged. You can then arrange a reschedule with reception.</p>
      </div>}
      {['manager','admin'].includes(role)&&r.customer_status==='accepted'&&r.manager_status==='pending'&&<div className="flex flex-wrap gap-2">
        <button className="btn" disabled={busy!==null} onClick={()=>void send('/api/v1/salon/replacements/'+r.id,'PATCH',{approve:true,note:'Customer consent recorded; replacement approved.'})}>Approve replacement</button>
        <button className="btn-ghost" disabled={busy!==null} onClick={()=>void send('/api/v1/salon/replacements/'+r.id,'PATCH',{approve:false,note:'Replacement not approved.'})}>Reject</button>
      </div>}
      {r.customer_status==='declined'&&<p className="text-sm text-muted">Customer declined. The original appointment remains unchanged; offer rescheduling alternatives.</p>}
    </article>)}
  </div>;
}
