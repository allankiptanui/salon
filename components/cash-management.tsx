'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { kes } from '@/lib/salon/format';

type Branch = { id: string; name: string };
type Entry = { id: string; entry_type: string; direction: string; amount: number; category: string | null; note: string | null; reference: string | null; created_at: string };
type Refund = { id: string; payment_id: string; amount: number; reason: string; branch_id: string; created_at: string };
type Reconciliation = { id: string; business_date: string; opening_float: number; collections: number; expenses: number; refunds: number; expected_closing: number; counted_closing: number; variance: number };
type Shift = { id: string; opened_at: string; closed_at: string | null; opening_float: number; expected_closing: number | null; counted_closing: number | null; variance: number | null };

export function CashManagement({ role, branch, branches, drawer, entries, pendingRefunds, reconciliations, shiftHistory, managerRefundLimit, businessDate }: {
  role: 'receptionist' | 'manager' | 'admin';
  branch: Branch;
  branches: Branch[];
  drawer: { id: string; opening_float: number; opened_at: string; opened_by: string } | null;
  entries: Entry[];
  pendingRefunds: Refund[];
  reconciliations: Reconciliation[];
  shiftHistory: Shift[];
  managerRefundLimit: number;
  businessDate: string;
}) {
  const router = useRouter();
  const [openingFloat, setOpeningFloat] = useState('0');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('Supplies');
  const [expenseNote, setExpenseNote] = useState('');
  const [expenseKey, setExpenseKey] = useState('');
  const [counted, setCounted] = useState('');
  const [dayCounted, setDayCounted] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [branchFilter, setBranchFilter] = useState(branch.id);

  const inflow = entries.filter((e) => e.direction === 'in').reduce((n,e)=>n+e.amount,0);
  const outflow = entries.filter((e) => e.direction === 'out').reduce((n,e)=>n+e.amount,0);
  const expected = (drawer?.opening_float ?? 0) + inflow - outflow;

  async function post(payload: Record<string, unknown>) {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/v1/salon/cash', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error?.message ?? 'Cash operation failed.');
      return body.data;
    } finally { setBusy(false); }
  }

  async function openDrawer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const result = await post({ action: 'open', branchId: branch.id, openingFloat: Number(openingFloat) });
      setMessage(result?.status === 'pending_approval' ? 'Drawer opening request sent to the branch manager. The drawer will become available after approval.' : 'Branch cash drawer opened. Record all cash collections and expenses against this shift.');
      router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not open drawer.'); }
  }
  async function addExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!drawer) return;
    try {
      const idempotencyKey=expenseKey||crypto.randomUUID(); setExpenseKey(idempotencyKey);
      await post({ action: 'expense', sessionId: drawer.id, amount: Number(expenseAmount), category: expenseCategory, note: expenseNote, idempotencyKey });
      setExpenseAmount(''); setExpenseNote(''); setExpenseKey(''); setMessage('Cash expense recorded in the branch drawer.');
      router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not record expense.'); }
  }
  async function closeDrawer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!drawer) return;
    try {
      const result = await post({ action: 'close', sessionId: drawer.id, counted: Number(counted), note });
      setMessage(`Shift closed. Expected ${kes(result.expected_closing)} · Counted ${kes(result.counted_closing)} · Variance ${kes(result.variance)}.`);
      setCounted(''); setNote(''); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not close drawer.'); }
  }
  async function reconcileDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const result = await post({ action: 'reconcile', branchId: branch.id, date: businessDate, counted: Number(dayCounted), note });
      setMessage(`Branch day reconciled. Expected ${kes(result.expected_closing)} · Variance ${kes(result.variance)}.`);
      setDayCounted(''); setNote(''); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not reconcile branch day.'); }
  }
  async function decideRefund(id: string, approved: boolean) {
    try {
      await post({ action: 'decide_refund', requestId: id, sessionId: drawer?.id, approved, cashReturned: approved, note: approved ? 'Approved and paid from branch cash drawer' : 'Rejected by administrator' });
      setMessage(approved ? 'Refund approved and recorded as a cash outflow.' : 'Refund request rejected.');
      router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not decide refund.'); }
  }

  return (
    <div className="space-y-6">
      {branches.length > 1 && <form method="get" className="card flex flex-wrap items-end gap-2">
        <label className="text-sm">Branch<select name="branch" value={branchFilter} onChange={(e)=>setBranchFilter(e.target.value)} className="field mt-1">
          {branches.map((b)=><option key={b.id} value={b.id}>{b.name}</option>)}
        </select></label><button className="btn-ghost" type="button" onClick={()=>{window.location.href=`/app/${role}/cash?branch=${branchFilter}`;}}>View branch</button>
      </form>}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card"><p className="text-xs text-muted">Opening float</p><p className="mt-1 text-xl font-semibold">{kes(drawer?.opening_float ?? 0)}</p></div>
        <div className="card"><p className="text-xs text-muted">Cash in this shift</p><p className="mt-1 text-xl font-semibold">{kes(inflow)}</p></div>
        <div className="card"><p className="text-xs text-muted">Cash out this shift</p><p className="mt-1 text-xl font-semibold">{kes(outflow)}</p></div>
        <div className="card"><p className="text-xs text-muted">Expected drawer balance</p><p className="mt-1 text-xl font-semibold">{kes(expected)}</p></div>
      </section>

      {!drawer ? (role !== 'admin' ? <section className="card">
        <h2 className="font-semibold">Open a cash drawer</h2>
        <p className="mt-1 text-sm text-muted">Open one branch till for this shift. Only one drawer can be open per branch at a time.</p>
        <form onSubmit={openDrawer} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-sm">Opening float (KES)<input className="field mt-1 max-w-44" type="number" min="0" step="1" value={openingFloat} onChange={(e)=>setOpeningFloat(e.target.value)} required /></label>
          <button className="btn" disabled={busy}>Open drawer</button>
        </form>
      </section> : <section className="card"><p className="text-sm text-muted">No open drawer. A receptionist or manager must open the branch till before cash can be collected or expenses recorded.</p></section>) : <>
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Active branch drawer</h2><p className="mt-1 text-xs text-muted">Opened {new Date(drawer.opened_at).toLocaleString('en-KE')}</p></div><span className="rounded-full bg-ok/10 px-3 py-1 text-xs text-ok">Open</span></div>
          {role !== 'admin' && <form onSubmit={addExpense} className="mt-4 grid gap-2 sm:grid-cols-4">
            <label className="text-sm">Expense amount<input className="field mt-1" type="number" min="1" step="1" value={expenseAmount} onChange={(e)=>setExpenseAmount(e.target.value)} required /></label>
            <label className="text-sm">Category<select className="field mt-1" value={expenseCategory} onChange={(e)=>setExpenseCategory(e.target.value)}><option>Supplies</option><option>Transport</option><option>Utilities</option><option>Maintenance</option><option>Petty cash</option><option>Other</option></select></label>
            <label className="text-sm sm:col-span-2">Description<input className="field mt-1" value={expenseNote} onChange={(e)=>setExpenseNote(e.target.value)} minLength={3} maxLength={500} required /></label>
            <div className="sm:col-span-4"><button className="btn" disabled={busy}>Record cash expense</button></div>
          </form>}
        </section>
        {role !== 'admin' && <section className="card">
          <h2 className="font-semibold">Close this shift</h2>
          <p className="mt-1 text-sm text-muted">Count the physical cash in the till. The system compares it with opening float + collections − expenses − refunds.</p>
          <form onSubmit={closeDrawer} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-sm">Counted cash (KES)<input className="field mt-1 max-w-48" type="number" min="0" step="1" value={counted} onChange={(e)=>setCounted(e.target.value)} required /></label>
            <label className="min-w-48 flex-1 text-sm">Closing note (optional)<input className="field mt-1" value={note} onChange={(e)=>setNote(e.target.value)} maxLength={500} /></label>
            <button className="btn" disabled={busy}>Close shift and reconcile</button>
          </form>
        </section>}
      </>}

      {['manager','admin'].includes(role) && !drawer && <section className="card">
        <h2 className="font-semibold">Branch-day reconciliation · {businessDate}</h2>
        <p className="mt-1 text-sm text-muted">Available after all shift drawers for this branch have been closed. This produces the branch-level daily cash variance record.</p>
        <form onSubmit={reconcileDay} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-sm">Final counted branch cash (KES)<input className="field mt-1 max-w-56" type="number" min="0" step="1" value={dayCounted} onChange={(e)=>setDayCounted(e.target.value)} required /></label>
          <button className="btn" disabled={busy}>Reconcile branch day</button>
        </form>
      </section>}

      {role !== 'receptionist' && <p className="text-xs text-muted">Manager direct cash-refund limit: {kes(managerRefundLimit)}. Refunds above this amount require administrator approval.</p>}
      {role === 'admin' && <section className="card">
        <h2 className="font-semibold">Refund approvals</h2>
        {!pendingRefunds.length ? <p className="mt-2 text-sm text-muted">No cash refunds are awaiting admin approval.</p> : <ul className="mt-3 space-y-3">
          {pendingRefunds.map((r)=><li key={r.id} className="rounded-xl border border-line p-3">
            <div className="flex flex-wrap justify-between gap-2"><strong>{kes(r.amount)}</strong><span className="text-xs text-muted">{branch.name}</span></div>
            <p className="mt-1 text-sm">{r.reason}</p><p className="mt-1 text-xs text-muted">Payment {r.payment_id.slice(0,8).toUpperCase()} · {new Date(r.created_at).toLocaleString('en-KE')}</p>
            <div className="mt-3 flex gap-2"><button type="button" className="btn" disabled={busy || !drawer} onClick={()=>decideRefund(r.id,true)}>Confirm cash returned & approve</button><button type="button" className="btn-ghost text-danger" disabled={busy} onClick={()=>decideRefund(r.id,false)}>Reject</button></div>
            {!drawer && <p className="mt-2 text-xs text-muted">Open the branch drawer to pay an approved refund.</p>}
          </li>)}
        </ul>}
      </section>}

      <section className="card">
        <h2 className="font-semibold">Cash movements in this shift</h2>
        {!entries.length ? <p className="mt-2 text-sm text-muted">No cash movements have been recorded in this shift.</p> : <div className="mt-3 overflow-x-auto"><table className="table-clean min-w-[38rem]"><thead><tr><th>Time</th><th>Type</th><th>Details</th><th>Direction</th><th className="text-right">Amount</th></tr></thead><tbody>
          {entries.map((e)=><tr key={e.id}><td>{new Date(e.created_at).toLocaleTimeString('en-KE')}</td><td className="capitalize">{e.entry_type.replace('_',' ')}</td><td>{e.category ?? e.note ?? e.reference ?? '—'}</td><td>{e.direction==='in'?'Cash in':'Cash out'}</td><td className="text-right">{kes(e.amount)}</td></tr>)}
        </tbody></table></div>}
      </section>
      <section className="card">
        <h2 className="font-semibold">Recent shift closes</h2>
        {!shiftHistory.length ? <p className="mt-2 text-sm text-muted">No shift cash counts have been recorded for this branch yet.</p> : <div className="mt-3 overflow-x-auto"><table className="table-clean min-w-[38rem]"><thead><tr><th>Opened</th><th>Closed</th><th>Opening float</th><th>Expected</th><th>Counted</th><th>Variance</th></tr></thead><tbody>
          {shiftHistory.map((s)=><tr key={s.id}><td>{new Date(s.opened_at).toLocaleString('en-KE')}</td><td>{s.closed_at?new Date(s.closed_at).toLocaleString('en-KE'):'Open'}</td><td>{kes(s.opening_float)}</td><td>{s.expected_closing==null?'—':kes(s.expected_closing)}</td><td>{s.counted_closing==null?'—':kes(s.counted_closing)}</td><td>{s.variance==null?'—':kes(s.variance)}</td></tr>)}
        </tbody></table></div>}
      </section>
      <section className="card">
        <h2 className="font-semibold">Branch-day reconciliation history</h2>
        {!reconciliations.length ? <p className="mt-2 text-sm text-muted">No completed branch-day reconciliations for this branch yet.</p> : <div className="mt-3 overflow-x-auto"><table className="table-clean min-w-[42rem]"><thead><tr><th>Business date</th><th>Collections</th><th>Expenses</th><th>Refunds</th><th>Expected</th><th>Counted</th><th>Variance</th></tr></thead><tbody>
          {reconciliations.map((r)=><tr key={r.id}><td>{r.business_date}</td><td>{kes(r.collections)}</td><td>{kes(r.expenses)}</td><td>{kes(r.refunds)}</td><td>{kes(r.expected_closing)}</td><td>{kes(r.counted_closing)}</td><td>{kes(r.variance)}</td></tr>)}
        </tbody></table></div>}
      </section>
      {message && <p role="status" className="rounded-xl border border-line bg-card p-3 text-sm">{message}</p>}
    </div>
  );
}
