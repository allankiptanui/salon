import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { RewardsMarketplace } from '@/components/rewards-marketplace';
import { RewardCatalogForm } from '@/components/reward-catalog-form';
import { RewardRedemptionAction } from '@/components/reward-redemption-action';
export const dynamic='force-dynamic';
export default async function RewardsPage({searchParams}:{searchParams:Promise<{branch?:string}>}){
 const s=await requireRole(['customer','manager','admin']);const sp=await searchParams;const db=admin();
 if(s.role==='customer'){
  const {data:branches}=await db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).eq('active',true).order('name');
  return <><PageHeader title="Rewards marketplace" description="Redeem points earned from completed, fully paid salon appointments."/><RewardsMarketplace branches={branches??[]}/></>;
 }
 const branchId=sp.branch&&s.branchIds.includes(sp.branch)?sp.branch:s.role==='manager'?s.branchId:'';
 const [{data:branches},{data:catalog,error:catalogError},{data:redemptions,error:redemptionError}]=await Promise.all([
  db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).eq('active',true).order('name'),
  db.from('salon_reward_catalog').select('id,title,description,branch_id,points_cost,stock_limit,redeemed_count,active').eq('salon_id',s.salonId).order('created_at',{ascending:false}).limit(200),
  db.from('customer_reward_redemptions').select('id,customer_id,branch_id,points_debited,status,redemption_code,created_at,profiles!customer_reward_redemptions_customer_id_fkey(full_name),salon_reward_catalog(title)').eq('salon_id',s.salonId).order('created_at',{ascending:false}).limit(500)
 ]);
 const visibleCatalog=(catalog??[]).filter((x:any)=>!branchId||!x.branch_id||x.branch_id===branchId);
 const visibleRedemptions=(redemptions??[]).filter((x:any)=>!branchId||x.branch_id===branchId);
 return <>
  <PageHeader title="Rewards operations" description="Configure customer rewards and fulfil point redemptions with an auditable approval trail."/>
  {s.role==='admin'&&<RewardCatalogForm branches={branches??[]}/>}
  {s.role==='admin'&&<form method="get" className="card mt-4 flex flex-wrap items-end gap-2"><label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}><option value="">All branches</option>{(branches??[]).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><button className="btn-ghost">Apply</button></form>}
  <section className="mt-8"><h2 className="label mb-3">Reward catalogue</h2>{catalogError?<p className="card text-sm text-danger">Catalogue could not be loaded.</p>:!visibleCatalog.length?<p className="card text-sm text-muted">No rewards have been created.</p>:<div className="grid gap-3 sm:grid-cols-2">{visibleCatalog.map((x:any)=><article key={x.id} className="card"><p className="font-semibold">{x.title}</p><p className="mt-1 text-sm text-muted">{x.description}</p><p className="mt-2 text-xs text-muted">{x.points_cost} points · {x.stock_limit===null?'Unlimited stock':Math.max(0,x.stock_limit-x.redeemed_count)+' remaining'} · {x.active?'Active':'Inactive'}</p></article>)}</div>}</section>
  <section className="mt-8"><h2 className="label mb-3">Redemption requests</h2>{redemptionError?<p className="card text-sm text-danger">Redemptions could not be loaded.</p>:!visibleRedemptions.length?<p className="card text-sm text-muted">No reward requests yet.</p>:<div className="space-y-2">{visibleRedemptions.map((x:any)=><article key={x.id} className="card flex flex-wrap items-center justify-between gap-3"><div><p className="font-semibold">{x.profiles?.full_name??'Customer'} · {x.salon_reward_catalog?.title??'Reward'}</p><p className="text-xs text-muted">{x.points_debited} points · {x.status} · code {x.redemption_code}</p></div><RewardRedemptionAction id={x.id} status={x.status} role={s.role}/></article>)}</div>}</section>
 </>;
}
