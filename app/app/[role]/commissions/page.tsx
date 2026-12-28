import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { CommissionRuleForm } from '@/components/commission-rule-form';
import { kes } from '@/lib/salon/format';

export const dynamic='force-dynamic';
export default async function Commissions({searchParams}:{searchParams:Promise<{branch?:string}>}){
 const s=await requireRole(['manager','admin']);
 const sp=await searchParams;
 const branchId=sp.branch&&s.branchIds.includes(sp.branch)?sp.branch:s.role==='manager'?s.branchId:'';
 const db=admin();
 const [{data:branches},{data:services},{data:rules,error}] = await Promise.all([
  db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).eq('active',true).order('name'),
  db.from('salon_services').select('id,name').eq('salon_id',s.salonId).eq('active',true).is('deleted_at',null).order('name'),
  db.from('staff_commission_rules').select('id,label,branch_id,service_id,calculation,rate,currency,effective_from,effective_to,active,created_at').eq('salon_id',s.salonId).order('created_at',{ascending:false}).limit(200)
 ]);
 const visible=(rules??[]).filter((x:any)=>!branchId||!x.branch_id||x.branch_id===branchId);
 return <>
  <PageHeader title="Commission policies" description="Effective-dated rules and the commission ledger are separate from tips and salon revenue."/>
  {s.role==='admin'&&<CommissionRuleForm branches={branches??[]} services={services??[]}/>}
  {s.role!=='admin'&&<form method="get" className="card mb-5 flex flex-wrap items-end gap-2"><label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}><option value="">All authorised branches</option>{(branches??[]).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><button className="btn-ghost">Apply</button></form>}
  <section className="mt-8"><h2 className="label mb-3">Configured rules</h2>{error?<p className="card text-sm text-danger">Commission rules could not be loaded.</p>:!visible.length?<p className="card text-sm text-muted">No commission rules are configured. No commission is accrued until an authorised admin creates an effective rule.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Rule</th><th>Scope</th><th>Calculation</th><th>Effective period</th><th>Status</th></tr></thead><tbody>{visible.map((x:any)=><tr key={x.id} className="border-b border-line last:border-0"><td className="py-2">{x.label}</td><td>{(branches??[]).find((b:any)=>b.id===x.branch_id)?.name??'All branches'} · {(services??[]).find((v:any)=>v.id===x.service_id)?.name??'All services'}</td><td>{x.calculation==='percentage'?String(x.rate)+'%':kes(Number(x.rate))+' fixed'}</td><td>{x.effective_from} – {x.effective_to??'open'}</td><td>{x.active?'Active':'Inactive'}</td></tr>)}</tbody></table></div>}</section>
  <p className="mt-5 text-xs text-muted">Commission accrual is created once when an appointment transitions to completed. A rule does not itself mark wages paid; payout approval and reconciliation remain separate payroll controls.</p>
 </>;
}
