import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';

export async function PATCH(req:Request) {
 const g=await guard('user:manage',{limit:30});if('res' in g)return g.res;
 if(g.s.role!=='admin')return fail(403,'forbidden','Only administrators can manage branch access.');
 const body=z.object({userId:z.string().uuid(),branchId:z.string().uuid(),active:z.boolean()}).safeParse(await req.json().catch(()=>null));
 if(!body.success)return fail(400,'invalid','Choose a user, branch and access state.');
 if(body.data.userId===g.s.userId)return fail(409,'cannot_change_self','You cannot change your own branch access.');
 const db=admin();
 const [{data:branch,error:branchError},{data:member,error:memberError}]=await Promise.all([
  db.from('salon_branches').select('id').eq('id',body.data.branchId).eq('salon_id',g.s.salonId).eq('active',true).maybeSingle(),
  db.from('salon_memberships').select('role,active').eq('salon_id',g.s.salonId).eq('user_id',body.data.userId).maybeSingle()
 ]);
 if(branchError||memberError)return dbFail(branchError??memberError);
 if(!branch||!member||!member.active||!['manager','receptionist'].includes(member.role))return fail(404,'not_found','An active manager or receptionist and branch are required.');
 if(member.role==='admin'||member.role==='owner')return fail(403,'protected_role','Admin and owner access is not managed through branch assignments.');
 const {data:assignmentId,error:writeError}=await db.rpc('set_salon_branch_assignment_for_salon',{
  p_actor:g.s.userId,p_salon:g.s.salonId,p_user:body.data.userId,p_branch:body.data.branchId,p_active:body.data.active
 });
 if(writeError){
  const message=String(writeError.message??'');
  if(message.includes('last_branch_access'))return fail(409,'last_branch_access','At least one active branch assignment must remain.');
  if(message.includes('cannot_change_self'))return fail(409,'cannot_change_self','You cannot change your own branch access.');
  if(message.includes('branch_not_found'))return fail(404,'branch_not_found','Branch not found.');
  if(message.includes('not_found'))return fail(404,'not_found','An active manager or receptionist assignment was not found.');
  if(message.includes('forbidden'))return fail(403,'forbidden','Only an authorised salon owner or admin can manage branch access.');
  return dbFail(writeError);
 }
 return ok({assignmentId,userId:body.data.userId,branchId:body.data.branchId,active:body.data.active});
}
