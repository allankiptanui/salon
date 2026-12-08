import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

export async function GET(req:Request,ctx:{params:Promise<{id:string}>}){
 const g=await authed();if('res' in g)return g.res;
 if(!['manager','admin'].includes(g.s.role))return fail(403,'forbidden','Only management can view waitlist scheduling options.');
 const {id}=await ctx.params;const url=new URL(req.url);const date=url.searchParams.get('date')??'';const staffId=url.searchParams.get('staff')??'';
 if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)||!z.string().uuid().safeParse(staffId).success)
  return fail(400,'invalid','Choose a date and stylist.');

 const db=admin();
 const {data:item,error}=await db.from('customer_waitlist').select('branch_id,service_id,status')
  .eq('id',id).eq('salon_id',g.s.salonId).maybeSingle();
 if(error)return dbFail(error);
 if(!item)return fail(404,'not_found','Waitlist request not found.');
 if(g.s.role==='manager'&&!g.s.branchIds.includes(item.branch_id))
  return fail(403,'branch_forbidden','This request belongs to another branch.');
 if(item.status!=='waiting')return fail(409,'invalid_transition','Only waiting requests can be offered a slot.');

 const [
  {data:staffProfile,error:staffProfileError},
  {data:membership,error:membershipError},
  {data:serviceLink,error:serviceLinkError}
 ]=await Promise.all([
  db.from('staff_profiles').select('user_id').eq('salon_id',g.s.salonId).eq('branch_id',item.branch_id)
   .eq('user_id',staffId).eq('active',true).maybeSingle(),
  db.from('salon_memberships').select('user_id').eq('salon_id',g.s.salonId)
   .eq('user_id',staffId).eq('role','staff').eq('active',true).maybeSingle(),
  db.from('staff_services').select('staff_id').eq('salon_id',g.s.salonId)
   .eq('staff_id',staffId).eq('service_id',item.service_id).maybeSingle()
 ]);
 if(staffProfileError)return dbFail(staffProfileError);
 if(membershipError)return dbFail(membershipError);
 if(serviceLinkError)return dbFail(serviceLinkError);
 if(!staffProfile||!membership||!serviceLink)return fail(409,'stylist_unavailable','That stylist is not active, assigned to this branch and qualified for the requested service.');

 const {data,error:slotError}=await db.rpc('get_slots_for_salon',{
  p_salon:g.s.salonId,p_branch:item.branch_id,p_service:item.service_id,p_staff:staffId,p_date:date
 });
 if(slotError)return dbFail(slotError);
 return ok(Array.isArray(data)?data.map((x:any)=>x.slot):[]);
}
