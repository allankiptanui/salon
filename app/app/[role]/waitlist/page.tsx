import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { CustomerWaitlist } from '@/components/customer-waitlist';
import { ManagerWaitlistOffer } from '@/components/manager-waitlist-offer';
import { QueryErrorState } from '@/components/ui/query-error-state';

export const dynamic='force-dynamic';
export default async function WaitlistPage({searchParams}:{searchParams:Promise<{branch?:string}>}){
 const s=await requireRole(['customer','manager','admin']);const sp=await searchParams;const db=admin();
 if(s.role==='customer'){
  const [{data:branches},{data:services},{data:staff},{data:links},{data:memberships}]=await Promise.all([
   db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('active',true).in('id',s.branchIds).order('name'),
   db.from('salon_services').select('id,name,branch_id').eq('salon_id',s.salonId).eq('active',true).is('deleted_at',null).order('name'),
   db.from('staff_profiles').select('user_id,branch_id,profiles!staff_profiles_user_id_fkey(full_name)').eq('salon_id',s.salonId).eq('active',true).in('branch_id',s.branchIds),
   db.from('staff_services').select('staff_id,service_id').eq('salon_id',s.salonId),
   db.from('salon_memberships').select('user_id').eq('salon_id',s.salonId).eq('role','staff').eq('active',true)
  ]);
  const activeStaffIds=new Set((memberships??[]).map((x:any)=>x.user_id));
  return <><PageHeader title="Waitlist and last-minute openings" description="Join a branch/service queue and receive an in-app notification when a suitable opening is offered."/><CustomerWaitlist branches={branches??[]} services={services??[]} stylists={(staff??[]).filter((x:any)=>activeStaffIds.has(x.user_id)).map((x:any)=>({id:x.user_id,branch_id:x.branch_id,name:x.profiles?.full_name??'Stylist'}))} links={links??[]}/></>;
 }
 const branchId=sp.branch&&s.branchIds.includes(sp.branch)?sp.branch:s.role==='manager'?s.branchId:'';
 const scopeBranches=branchId?[branchId]:s.branchIds;
 const {data:expiredOffers}=await db.from('customer_waitlist').update({status:'expired',updated_at:new Date().toISOString()}).eq('salon_id',s.salonId).eq('status','offered').in('branch_id',scopeBranches).lte('offer_expires_at',new Date().toISOString()).select('customer_id');
 if(expiredOffers?.length){const notices=expiredOffers.map((x:any)=>({user_id:x.customer_id,salon_id:s.salonId,title:'Waitlist offer expired',body:'A waitlist offer expired. You can join the waitlist again for another opening.'}));await db.from('notifications').insert(notices);}
 let q=db.from('customer_waitlist').select('id,branch_id,customer_id,service_id,preferred_staff_id,desired_date,time_preference,status,offered_start,offer_expires_at,created_at,profiles!customer_waitlist_customer_id_fkey(full_name),salon_services!customer_waitlist_service_id_fkey(name),salon_branches!customer_waitlist_branch_id_fkey(name)').eq('salon_id',s.salonId).in('status',['waiting','offered']).order('created_at',{ascending:true}).limit(300);
 if(s.role==='manager')q=q.in('branch_id',s.branchIds);if(branchId)q=q.eq('branch_id',branchId);
 const [{data:items,error},{data:branches},{data:staff,error:staffError},{data:links,error:linksError},{data:memberships,error:membershipError}]=await Promise.all([
  q,db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).eq('active',true).order('name'),
  db.from('staff_profiles').select('user_id,branch_id,profiles!staff_profiles_user_id_fkey(full_name)').eq('salon_id',s.salonId).eq('active',true).in('branch_id',branchId?[branchId]:s.branchIds),
  db.from('staff_services').select('staff_id,service_id').eq('salon_id',s.salonId),
  db.from('salon_memberships').select('user_id').eq('salon_id',s.salonId).eq('role','staff').eq('active',true)
 ]);
 if(staffError)console.error('[waitlist] qualified stylist lookup failed:',staffError.message);
 if(membershipError)console.error('[waitlist] active staff membership lookup failed:',membershipError.message);
 if(linksError)console.error('[waitlist] stylist service lookup failed:',linksError.message);
 return <>
  <PageHeader title="Branch waitlist" description="Offer a verified available slot to a customer. Offers expire after 30 minutes and do not reserve the slot until accepted."/>
  {(staffError||linksError||membershipError)&&<p role="alert" className="card mb-4 text-sm text-danger">Qualified stylists could not be loaded. Check the staff profile and service-assignment data, then refresh. This is a data lookup error, not confirmation that no stylist is qualified.</p>}
  {s.role==='admin'&&<form method="get" className="card mb-5 flex flex-wrap items-end gap-2"><label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}><option value="">All branches</option>{(branches??[]).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><button className="btn-ghost">Apply</button></form>}
  {error?<QueryErrorState title="Waitlist unavailable" message="The waitlist could not be loaded. Retry, or contact an administrator if the problem continues." />:!items?.length?<p className="card text-sm text-muted">No active waitlist requests.</p>:<div className="space-y-3">{items.map((x:any)=>{
   const activeStaffIds=new Set((memberships??[]).map((m:any)=>m.user_id));
   const eligible=(staff??[]).filter((st:any)=>activeStaffIds.has(st.user_id)&&st.branch_id===x.branch_id&&(links??[]).some((l:any)=>l.staff_id===st.user_id&&l.service_id===x.service_id)).map((st:any)=>({id:st.user_id,name:st.profiles?.full_name??'Stylist'}));
   return <article key={x.id} className="card"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{x.profiles?.full_name??'Customer'} · {x.salon_services?.name??'Service'}</p><p className="text-xs text-muted">{x.salon_branches?.name??'Branch'} · {x.desired_date??'Flexible date'} · {x.time_preference} · {x.status}</p>{x.status==='offered'&&<p className="mt-1 text-sm">Offer: {new Date(x.offered_start).toLocaleString('en-KE')} · expires {new Date(x.offer_expires_at).toLocaleTimeString('en-KE')}</p>}</div><span className="text-xs text-muted">{new Date(x.created_at).toLocaleString('en-KE')}</span></div>
   {x.status==='waiting'&&!staffError&&!linksError&&!membershipError&&<ManagerWaitlistOffer id={x.id} staff={eligible} preferredStaffId={x.preferred_staff_id}/>} 
   {x.status==='waiting'&&!staffError&&!linksError&&!membershipError&&!eligible.length&&<p className="mt-2 text-xs text-muted">No active stylist is currently assigned to this service at this branch. Assign the service under Team, then refresh this waitlist.</p>}
  </article>;
  })}</div>}
 </>;
}
