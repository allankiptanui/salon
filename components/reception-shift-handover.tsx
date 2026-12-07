'use client';

import { useState } from 'react';

type Handover = {
  id:string; created_by:string; handover_to:string|null; notes:string; acknowledged_by:string|null; acknowledged_at:string|null;
  open_queue_count:number; pending_appointment_count:number; cash_variance:number|string; created_at:string;
};

export function ReceptionShiftHandover({branchId,branchName,currentUserId,initialRows}:{branchId:string;branchName:string;currentUserId:string;initialRows:Handover[]}) {
  const [rows,setRows]=useState(initialRows);
  const [handoverTo,setHandoverTo]=useState('');
  const [notes,setNotes]=useState('');
  const [queueCount,setQueueCount]=useState('0');
  const [appointmentCount,setAppointmentCount]=useState('0');
  const [cashVariance,setCashVariance]=useState('0');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');


  async function acknowledge(id:string) {
    setError('');setSuccess('');
    try {
      const response=await fetch('/api/v1/salon/reception/handovers',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.error?.message??'Could not acknowledge the handover.');
      setRows(current=>current.map(row=>row.id===id?{...row,acknowledged_by:result.data.acknowledged_by,acknowledged_at:result.data.acknowledged_at}:row));
      setSuccess('Handover acknowledged.');
    } catch(cause) {setError(cause instanceof Error?cause.message:'Network error. Please retry.');}
  }

  async function submit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError('');setSuccess('');
    try {
      const response=await fetch('/api/v1/salon/reception/handovers',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({branchId,handoverTo,notes,openQueueCount:Number(queueCount),
          pendingAppointmentCount:Number(appointmentCount),cashVariance:Number(cashVariance)})
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.error?.message??'Could not save the handover.');
      setRows(current=>[result.data,...current].slice(0,15));
      setHandoverTo('');setNotes('');setQueueCount('0');setAppointmentCount('0');setCashVariance('0');
      setSuccess('Shift handover recorded and added to the branch audit trail.');
    } catch(cause) {setError(cause instanceof Error?cause.message:'Network error. Please retry.');}
    finally {setBusy(false);}
  }

  return <section className="card space-y-4">
    <div><h2 className="font-semibold">Reception shift handover</h2><p className="text-sm text-muted">{branchName} · Record unfinished work before handing the desk to another person.</p></div>
    <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm">Handover to (optional)<input className="field mt-1" value={handoverTo} onChange={e=>setHandoverTo(e.target.value)} maxLength={100} placeholder="Next receptionist or manager"/></label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">Customers still queued<input className="field mt-1" type="number" min="0" max="10000" value={queueCount} onChange={e=>setQueueCount(e.target.value)} required/></label>
        <label className="text-sm">Appointments needing follow-up<input className="field mt-1" type="number" min="0" max="10000" value={appointmentCount} onChange={e=>setAppointmentCount(e.target.value)} required/></label>
        <label className="text-sm">Cash variance (KES)<input className="field mt-1" type="number" step="0.01" min="-10000000" max="10000000" value={cashVariance} onChange={e=>setCashVariance(e.target.value)} required/></label>
      </div>
      <label className="block text-sm">Handover notes<textarea className="field mt-1" rows={4} minLength={10} maxLength={2000} required value={notes} onChange={e=>setNotes(e.target.value)} placeholder="List customers waiting, pending offers, unpaid deposits, callbacks, incidents and any cash-drawer issue. Do not include passwords or payment credentials."/></label>
      {error&&<p role="alert" className="text-sm text-danger">{error}</p>}
      {success&&<p role="status" className="text-sm text-success">{success}</p>}
      <button className="btn" disabled={busy||notes.trim().length<10}>{busy?'Saving handover…':'Record shift handover'}</button>
    </form>
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">Recent handovers</h3>
      {!rows.length?<p className="text-sm text-muted">No handovers have been recorded for this branch.</p>:rows.map(row=><article key={row.id} className="rounded-xl border border-line p-3">
        <div className="flex flex-wrap justify-between gap-2"><p className="text-sm font-medium">{row.handover_to ? 'Handover to ' + row.handover_to : 'Shift handover'}</p><time className="text-xs text-muted">{new Date(row.created_at).toLocaleString('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'})}</time></div>
        <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{row.notes}</p>
        <p className="mt-2 text-xs text-muted">Queue: {row.open_queue_count} · Appointment follow-ups: {row.pending_appointment_count} · Cash variance: KES {Number(row.cash_variance).toLocaleString('en-KE')}</p>
        <div className="mt-2 flex items-center justify-between gap-2"><p className="text-xs text-muted">{row.acknowledged_at?'Acknowledged':'Awaiting acknowledgement'}</p>{!row.acknowledged_at&&row.created_by!==currentUserId&&<button type="button" className="btn-ghost btn-sm" onClick={()=>void acknowledge(row.id)}>Acknowledge handover</button>}</div>
      </article>)}
    </div>
  </section>;
}
