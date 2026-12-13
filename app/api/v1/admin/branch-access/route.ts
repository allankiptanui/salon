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
 const {data:existing,error:existingError}=await db.from('salon_branch_assignments')
  .select('id,active').eq('salon_id',g.s.salonId).eq('user_id',body.data.userId).eq('branch_id',body.data.branchId).maybeSingle();
 if(existingError)return dbFail(existingError);
 if(!body.data.active) {
  const {count,error}=await db.from('salon_branch_assignments').select('id',{count:'exact',head:true})
   .eq('salon_id',g.s.salonId).eq('user_id',body.data.userId).eq('active',true);
  if(error)return dbFail(error);
  if((count??0)<=1)return fail(409,'last_branch_access','At least one active branch assignment must remain.');
 }
 const write=existing
  ? await db.from('salon_branch_assignments').update({active:body.data.active,assigned_by:g.s.userId}).eq('id',existing.id).select('id').single()
  : await db.from('salon_branch_assignments').insert({salon_id:g.s.salonId,user_id:body.data.userId,branch_id:body.data.branchId,assigned_by:g.s.userId,active:body.data.active}).select('id').single();
 if(write.error)return dbFail(write.error);
 await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,
  action:body.data.active?'access.branch_restored':'access.branch_deactivated',entity:'salon_branch_assignment',entity_id:write.data.id,
  meta:{user_id:body.data.userId,branch_id:body.data.branchId,role:member.role}});
 return ok({userId:body.data.userId,branchId:body.data.branchId,active:body.data.active});
}
