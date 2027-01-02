import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';

const ASSIGNABLE_ROLES = ['manager','receptionist','staff'] as const;

export async function GET() {
  const g = await guard('branch:assign', { limit: 60 });
  if ('res' in g) return g.res;
  const db = admin();
  const [{ data: members, error: memberError }, { data: assignments, error: assignmentError }] = await Promise.all([
    db.from('salon_memberships').select('user_id,role,profiles!salon_memberships_user_id_fkey(full_name,email)')
      .eq('salon_id',g.s.salonId).in('role',[...ASSIGNABLE_ROLES]).eq('active',true),
    db.from('salon_branch_assignments').select('id,user_id,branch_id,active,created_at')
      .eq('salon_id',g.s.salonId).eq('active',true)
  ]);
  if (memberError || assignmentError) return dbFail(memberError ?? assignmentError);
  return ok({ members: members ?? [], assignments: assignments ?? [] });
}

export async function POST(req: Request) {
  const g = await guard('branch:assign', { limit: 30 });
  if ('res' in g) return g.res;
  const parsed = z.object({ userId:z.string().uuid(), branchId:z.string().uuid(), active:z.boolean().default(true) })
    .safeParse(await req.json().catch(()=>null));
  if (!parsed.success) return fail(400,'invalid_assignment','Choose a valid staff member and branch.');
  const db = admin();
  const [{data:member,error:memberError},{data:branch,error:branchError}] = await Promise.all([
    db.from('salon_memberships').select('user_id,role').eq('salon_id',g.s.salonId).eq('user_id',parsed.data.userId)
      .in('role',[...ASSIGNABLE_ROLES]).eq('active',true).maybeSingle(),
    db.from('salon_branches').select('id').eq('salon_id',g.s.salonId).eq('id',parsed.data.branchId).eq('active',true).maybeSingle()
  ]);
  if (memberError || branchError) return dbFail(memberError ?? branchError);
  if (!member || !branch) return fail(400,'invalid_assignment','The staff member and branch must both be active in this salon.');
  const {data:assignmentId,error}=await db.rpc('set_salon_branch_assignment_for_salon',{
    p_actor:g.s.userId,p_salon:g.s.salonId,p_user:parsed.data.userId,p_branch:parsed.data.branchId,p_active:parsed.data.active
  });
  if(error){
    const message=String(error.message??'');
    if(message.includes('last_branch_access'))return fail(409,'last_branch_access','At least one active branch assignment must remain.');
    if(message.includes('cannot_change_self'))return fail(409,'cannot_change_self','You cannot change your own branch access.');
    if(message.includes('branch_not_found'))return fail(404,'branch_not_found','Branch not found.');
    if(message.includes('not_found'))return fail(404,'not_found','An active staff assignment was not found.');
    if(message.includes('forbidden'))return fail(403,'forbidden','Only an authorised salon owner or admin can manage branch assignments.');
    return dbFail(error);
  }
  const {data:assignment,error:readError}=await db.from('salon_branch_assignments')
    .select('id,user_id,branch_id,active').eq('id',assignmentId).single();
  if(readError)return dbFail(readError);
  return ok({assignment});
}
