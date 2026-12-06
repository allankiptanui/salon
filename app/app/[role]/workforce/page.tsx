import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { OvertimeReviewActions } from '@/components/overtime-review-actions';
import { WorkforceLedgerAction } from '@/components/workforce-ledger-action';
import { kes } from '@/lib/salon/format';

export const dynamic='force-dynamic';

export default async function Workforce({searchParams}:{searchParams:Promise<{branch?:string}>}){
  const s=await requireRole(['staff','manager','admin']);
  const sp=await searchParams;
  const branchId=s.role==='staff'?s.branchId:(sp.branch&&s.branchIds.includes(sp.branch)?sp.branch:s.role==='manager'?s.branchId:'');
  const db=admin();
  const [{data:branches},{data:entries},{data:overtime},{data:tips},{data:commissions}] = await Promise.all([
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).eq('active',true).order('name'),
    db.from('staff_time_entries').select('id,staff_id,branch_id,clock_in_at,clock_out_at,break_minutes,staff_profiles:staff_profiles!staff_time_entries_staff_id_fkey(profiles(full_name))').eq('salon_id',s.salonId).gte('clock_in_at',new Date(Date.now()-31*86400000).toISOString()).order('clock_in_at',{ascending:false}).limit(500),
    db.from('staff_overtime_requests').select('id,staff_id,branch_id,requested_minutes,actual_minutes,reason,status,created_at,staff_profiles!staff_overtime_requests_staff_id_fkey(profiles(full_name))').eq('salon_id',s.salonId).order('created_at',{ascending:false}).limit(500),
    db.from('appointment_tips').select('id,staff_id,branch_id,amount,status,method,created_at,staff_profiles!appointment_tips_staff_id_fkey(profiles(full_name))').eq('salon_id',s.salonId).order('created_at',{ascending:false}).limit(500),
    db.from('staff_commission_ledger').select('id,staff_id,branch_id,commission_amount,status,created_at,staff_profiles!staff_commission_ledger_staff_id_fkey(profiles(full_name))').eq('salon_id',s.salonId).order('created_at',{ascending:false}).limit(500)
  ]);
  const visible=(rows:any[])=> (rows??[]).filter((x:any)=>(s.role==='staff'?x.staff_id===s.userId:(!branchId||x.branch_id===branchId)&&(s.role==='admin'||s.branchIds.includes(x.branch_id))));
  const visibleEntries=visible(entries??[]);
  const visibleOvertime=visible(overtime??[]);
  const visibleTips=visible(tips??[]);
  const visibleCommissions=(commissions??[]).filter((x:any)=>s.role==='staff'?x.staff_id===s.userId:(!branchId||x.branch_id===branchId)&&(s.role==='admin'||s.branchIds.includes(x.branch_id)));
  const openHours=visibleEntries.filter((x:any)=>!x.clock_out_at);
  const pending=visibleOvertime.filter((x:any)=>x.status==='pending'||x.status==='needs_admin_approval');
  return <>
    <PageHeader title={s.role==='staff'?'My work records':'Workforce operations'} description="Attendance, overtime, tips and commission records. These are operational records, not payroll advice." />
    {s.role!=='staff'&&<form method="get" className="card mb-5 flex flex-wrap items-end gap-2"><label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}><option value="">All authorised branches</option>{(branches??[]).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><button className="btn-ghost">Apply</button></form>}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <div className="card"><p className="label">Open shifts</p><p className="text-xl font-semibold">{openHours.length}</p></div>
      <div className="card"><p className="label">Overtime awaiting action</p><p className="text-xl font-semibold">{pending.length}</p></div>
      <div className="card"><p className="label">Tips recorded</p><p className="text-xl font-semibold">{kes(visibleTips.filter((x:any)=>x.status!=='reversed').reduce((n:number,x:any)=>n+x.amount,0))}</p></div>
      <div className="card"><p className="label">Commission ledger</p><p className="text-xl font-semibold">{kes(visibleCommissions.filter((x:any)=>x.status!=='reversed').reduce((n:number,x:any)=>n+x.commission_amount,0))}</p></div>
    </div>
    <section className="mt-8"><h2 className="label mb-3">Overtime requests</h2>{!visibleOvertime.length?<p className="card text-sm text-muted">No overtime requests recorded.</p>:<div className="space-y-2">{visibleOvertime.map((x:any)=><article key={x.id} className="card flex flex-wrap items-start justify-between gap-3"><div><p className="font-medium">{x.staff_profiles?.profiles?.full_name??'Staff member'} · {x.requested_minutes} minutes</p><p className="text-sm text-muted">{x.reason}</p><p className="text-xs text-muted">{new Date(x.created_at).toLocaleString('en-KE')} · {x.status.replaceAll('_',' ')}</p></div>{(s.role!=='staff'&&(x.status==='pending'||(s.role==='admin'&&x.status==='needs_admin_approval')))&&<OvertimeReviewActions id={x.id} />}</article>)}</div>}</section>
    <section className="mt-8"><h2 className="label mb-3">Recent time entries</h2>{!visibleEntries.length?<p className="card text-sm text-muted">No time entries recorded in the last 31 days.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Staff</th><th>Clock in</th><th>Clock out</th><th>Break</th><th>Net hours</th></tr></thead><tbody>{visibleEntries.map((x:any)=><tr key={x.id} className="border-b border-line last:border-0"><td className="py-2">{x.staff_profiles?.profiles?.full_name??x.staff_id.slice(0,8)}</td><td>{new Date(x.clock_in_at).toLocaleString('en-KE')}</td><td>{x.clock_out_at?new Date(x.clock_out_at).toLocaleString('en-KE'):'Open'}</td><td>{x.break_minutes} min</td><td>{x.clock_out_at?Math.max(0,(new Date(x.clock_out_at).getTime()-new Date(x.clock_in_at).getTime())/3600000-x.break_minutes/60).toFixed(2):'—'}</td></tr>)}</tbody></table></div>}</section>
    <section className="mt-8"><h2 className="label mb-3">Tips ledger</h2>{!visibleTips.length?<p className="card text-sm text-muted">No tips recorded yet.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Stylist</th><th>Amount</th><th>Method</th><th>Status</th><th>Recorded</th><th>Action</th></tr></thead><tbody>{visibleTips.map((x:any)=><tr key={x.id} className="border-b border-line last:border-0"><td className="py-2">{x.staff_profiles?.profiles?.full_name??x.staff_id.slice(0,8)}</td><td>{kes(x.amount)}</td><td>{x.method}</td><td>{x.status.replaceAll('_',' ')}</td><td>{new Date(x.created_at).toLocaleDateString('en-KE')}</td><td>{s.role!=='staff'&&x.status==='pending'&&<WorkforceLedgerAction id={x.id} kind="tip" action="reconcile"/>}{s.role==='admin'&&x.status==='reconciled'&&<WorkforceLedgerAction id={x.id} kind="tip" action="payout"/>}</td></tr>)}</tbody></table></div>}</section>
    <section className="mt-8"><h2 className="label mb-3">Commission ledger</h2>{!visibleCommissions.length?<p className="card text-sm text-muted">No commission entries have been generated. Commission rules must be configured and approved before accruals can be calculated.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Staff</th><th>Commission</th><th>Status</th><th>Date</th><th>Action</th></tr></thead><tbody>{visibleCommissions.map((x:any)=><tr key={x.id} className="border-b border-line last:border-0"><td className="py-2">{x.staff_profiles?.profiles?.full_name??x.staff_id.slice(0,8)}</td><td>{kes(x.commission_amount)}</td><td>{x.status}</td><td>{new Date(x.created_at).toLocaleDateString('en-KE')}</td><td>{s.role!=='staff'&&x.status==='accrued'&&<WorkforceLedgerAction id={x.id} kind="commission" action="approve"/>}{s.role==='admin'&&x.status==='approved'&&<WorkforceLedgerAction id={x.id} kind="commission" action="paid"/>}</td></tr>)}</tbody></table></div>}</section>
  </>;
}
