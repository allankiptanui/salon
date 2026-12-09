'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Person = { id: string; label: string; role: 'manager' | 'receptionist'; branchIds: string[] };
type Branch = { id: string; name: string };
type Schedule = { id: string; user_id: string; branch_id: string; weekday: number; start_time: string; end_time: string };
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function WorkforceScheduleManager({ people, branches, schedules }: {
  people: Person[]; branches: Branch[]; schedules: Schedule[];
}) {
  const router = useRouter();
  const [userId, setUserId] = useState(people[0]?.id ?? '');
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [weekday, setWeekday] = useState('1');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const selectedPerson = people.find(person => person.id === userId);
  const availableBranches = branches.filter(branch => selectedPerson?.branchIds.includes(branch.id));

  async function assign() {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/v1/salon/workforce-schedules', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, branchId, weekday: Number(weekday), startTime, endTime })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? 'Could not assign this shift.');
      setMessage('Shift assigned.');
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not assign this shift.');
    } finally { setBusy(false); }
  }

  async function remove(id: string) {
    if (!window.confirm('Remove this scheduled shift?')) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/v1/salon/workforce-schedules?id=' + encodeURIComponent(id), { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? 'Could not remove this shift.');
      setMessage('Shift removed.');
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not remove this shift.');
    } finally { setBusy(false); }
  }

  return <section className="space-y-4">
    <div className="card space-y-3">
      <div><h2 className="font-semibold">Assign a weekly shift</h2><p className="mt-1 text-sm text-muted">Only active manager and receptionist branch assignments are eligible. Each person has one scheduled shift per weekday. The assigned branch determines where they clock in.</p></div>
      {!people.length ? <p className="text-sm text-muted">No active managers or receptionists with branch assignments were found.</p> : <>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Team member<select className="field mt-1 w-full" value={userId} onChange={e => { setUserId(e.target.value); const p=people.find(x=>x.id===e.target.value); setBranchId(p?.branchIds[0]??''); }}><option value="">Choose a person</option>{people.map(p=><option key={p.id} value={p.id}>{p.label} · {p.role}</option>)}</select></label>
          <label className="text-sm">Scheduled branch<select className="field mt-1 w-full" value={branchId} onChange={e=>setBranchId(e.target.value)}><option value="">Choose a branch</option>{availableBranches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className="text-sm">Day<select className="field mt-1 w-full" value={weekday} onChange={e=>setWeekday(e.target.value)}>{days.map((day,i)=><option key={day} value={i}>{day}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-2"><label className="text-sm">Start<input className="field mt-1 w-full" type="time" value={startTime} onChange={e=>setStartTime(e.target.value)}/></label><label className="text-sm">End<input className="field mt-1 w-full" type="time" value={endTime} onChange={e=>setEndTime(e.target.value)}/></label></div>
        </div>
        <button className="btn-primary" type="button" disabled={busy||!userId||!branchId||endTime<=startTime} onClick={assign}>{busy?'Saving…':'Assign shift'}</button>
      </>}
      {message&&<p role="status" className="text-sm text-muted">{message}</p>}
    </div>
    <div className="card overflow-x-auto !p-0"><table className="w-full min-w-[620px] text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="p-3">Team member</th><th>Role</th><th>Day</th><th>Branch</th><th>Hours</th><th></th></tr></thead><tbody>
      {schedules.map(item=>{const person=people.find(p=>p.id===item.user_id);const branch=branches.find(b=>b.id===item.branch_id);return <tr key={item.id} className="border-b border-line last:border-0"><td className="p-3 font-medium">{person?.label??'Inactive/unassigned member'}</td><td>{person?.role??'—'}</td><td>{days[item.weekday]}</td><td>{branch?.name??'Branch'}</td><td>{item.start_time.slice(0,5)}–{item.end_time.slice(0,5)}</td><td className="p-3 text-right"><button type="button" className="text-danger underline underline-offset-2" disabled={busy} onClick={()=>remove(item.id)}>Remove</button></td></tr>;})}
      {!schedules.length&&<tr><td className="p-4 text-sm text-muted" colSpan={6}>No manager or receptionist shifts have been assigned yet.</td></tr>}
    </tbody></table></div>
  </section>;
}
