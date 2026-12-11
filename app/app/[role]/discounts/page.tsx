import {requireRole} from '@/lib/session';
import {admin} from '@/lib/supabase/admin';
import {PageHeader} from '@/components/ui/page-header';
import {DiscountRuleCreateForm} from '@/components/discount-rule-create-form';
import {DiscountApplyForm} from '@/components/discount-apply-form';
import {DiscountRuleToggle} from '@/components/discount-rule-toggle';
import {kes} from '@/lib/salon/format';

export const dynamic='force-dynamic';
export default async function Discounts({searchParams}:{searchParams:Promise<{branch?:string}>}){
 const s=await requireRole(['manager','admin']);const sp=await searchParams;
 const branchId=sp.branch&&s.branchIds.includes(sp.branch)?sp.branch:s.role==='manager'?s.branchId:'';
 const branchesQuery=admin().from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('active',true).in('id',s.branchIds).order('name');
 const db=admin();const branchFilter=branchId?[branchId]:s.branchIds;
 const [{data:branches},{data:services},{data:rules,error:ruleError},{data:appointments,error:appointmentError}]=await Promise.all([
  branchesQuery,
  db.from('salon_services').select('id,name').eq('salon_id',s.salonId).eq('active',true).is('deleted_at',null).order('name'),
  db.from('discount_rules').select('id,name,branch_id,service_id,discount_type,discount_value,max_discount_amount,starts_at,ends_at,active').eq('salon_id',s.salonId).order('created_at',{ascending:false}).limit(200),
  db.from('appointments').select('id,branch_id,starts_at,price,gross_price,discount_amount,status,payment_status,profiles!appointments_customer_id_fkey(full_name),salon_services!appointments_service_id_fkey(name)').eq('salon_id',s.salonId).in('branch_id',branchFilter).in('status',['pending','confirmed']).eq('payment_status','unpaid').eq('discount_amount',0).gte('starts_at',new Date().toISOString()).order('starts_at').limit(200)
 ]);
 const scopedRules=(rules??[]).filter((r:any)=>(!r.branch_id||r.branch_id===branchId||!branchId));
 const visibleRules=scopedRules.filter((r:any)=>s.role==='admin'||r.active);
 const eligibleRules=visibleRules.filter((r:any)=>r.active&&new Date(r.starts_at)<=new Date()&&(!r.ends_at||new Date(r.ends_at)>new Date()));
 const visibleAppointments=appointments??[];
 return <>
  <PageHeader title="Discount authorization" description="Only managers and administrators can apply configured discounts. Every application requires a reason and is recorded in the appointment audit trail."/>
  {s.role==='admin'&&<DiscountRuleCreateForm branches={(branches??[]).map((x:any)=>({id:x.id,name:x.name}))} services={(services??[]).map((x:any)=>({id:x.id,name:x.name,branch_id:x.branch_id}))}/>}
  {(branches??[]).length>1&&<form method="get" className="card mt-5 flex flex-wrap items-end gap-2"><label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}><option value="">All authorized branches</option>{(branches??[]).map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><button className="btn-ghost">Apply</button></form>}
  <section className="mt-8"><h2 className="label mb-3">Active discount rules</h2>{ruleError?<p className="card text-sm text-danger">Discount rules could not be loaded.</p>:!visibleRules.length?<p className="card text-sm text-muted">No active discount rules are available in this scope.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Rule</th><th>Scope</th><th>Discount</th><th>Maximum</th><th>Validity</th>{s.role==='admin'&&<th>Control</th>}</tr></thead><tbody>{visibleRules.map((r:any)=><tr key={r.id} className="border-b border-line last:border-0"><td className="py-2">{r.name}</td><td>{(branches??[]).find((b:any)=>b.id===r.branch_id)?.name??'All branches'} · {(services??[]).find((v:any)=>v.id===r.service_id)?.name??'All services'}</td><td>{r.discount_type==='percentage'?r.discount_value+'%':kes(Number(r.discount_value))}</td><td>{r.max_discount_amount?kes(r.max_discount_amount):'No cap'}</td><td>{new Date(r.starts_at).toLocaleString('en-KE')} – {r.ends_at?new Date(r.ends_at).toLocaleString('en-KE'):'Open'}</td>{s.role==='admin'&&<td><DiscountRuleToggle ruleId={r.id} active={r.active}/></td>}</tr>)}</tbody></table></div>}</section>
  <section className="mt-8"><h2 className="label mb-3">Appointments eligible for discount</h2>{appointmentError?<p className="card text-sm text-danger">Eligible appointments could not be loaded.</p>:!visibleAppointments.length?<p className="card text-sm text-muted">There are no upcoming unpaid appointments eligible for a discount in this scope.</p>:<div className="space-y-3">{visibleAppointments.map((a:any)=>{const svc=Array.isArray(a.salon_services)?a.salon_services[0]:a.salon_services;const customer=Array.isArray(a.profiles)?a.profiles[0]:a.profiles;const options=eligibleRules.filter((r:any)=>(!r.branch_id||r.branch_id===a.branch_id)&&(!r.service_id||r.service_id===a.service_id));return <article key={a.id} className="card"><div className="flex flex-wrap justify-between gap-2"><div><p className="font-medium">{customer?.full_name??'Customer'} · {svc?.name??'Service'}</p><p className="text-xs text-muted">{new Date(a.starts_at).toLocaleString('en-KE')} · #{a.id.slice(0,8).toUpperCase()}</p></div><div className="text-right"><p className="font-semibold">{kes(a.price)}</p><p className="text-xs text-muted">{a.status} · {a.payment_status}</p></div></div><DiscountApplyForm appointmentId={a.id} rules={options} grossPrice={a.gross_price??a.price}/></article>})}</div>}</section>
 </>;
}
