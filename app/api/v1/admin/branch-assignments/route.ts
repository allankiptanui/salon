import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';

export async function GET() {
  const g = await guard('branch:assign', { limit: 60 });
  if ('res' in g) return g.res;
  const db = admin();
  const [{ data: managers, error: managerError }, { data: assignments, error: assignmentError }] = await Promise.all([
    db.from('salon_memberships').select('user_id,profiles!salon_memberships_user_id_fkey(full_name,email)')
      .eq('salon_id',g.s.salonId).eq('role','manager').eq('active',true),
    db.from('salon_branch_assignments').select('id,user_id,branch_id,active,created_at')
      .eq('salon_id',g.s.salonId).eq('active',true)
  ]);
  if (managerError || assignmentError) return dbFail(managerError ?? assignmentError);
  return ok({ managers: managers ?? [], assignments: assignments ?? [] });
}

export async function POST(req: Request) {
  const g = await guard('branch:assign', { limit: 30 });
  if ('res' in g) return g.res;
  const parsed = z.object({ userId:z.string().uuid(), branchId:z.string().uuid(), active:z.boolean().default(true) })
    .safeParse(await req.json().catch(()=>null));
  if (!parsed.success) return fail(400,'invalid_assignment','Choose a valid manager and branch.');
  const db = admin();
  const [{data:manager,error:managerError},{data:branch,error:branchError}] = await Promise.all([
    db.from('salon_memberships').select('user_id').eq('salon_id',g.s.salonId).eq('user_id',parsed.data.userId).eq('role','manager').eq('active',true).maybeSingle(),
    db.from('salon_branches').select('id').eq('salon_id',g.s.salonId).eq('id',parsed.data.branchId).eq('active',true).maybeSingle()
  ]);
  if (managerError || branchError) return dbFail(managerError ?? branchError);
  if (!manager || !branch) return fail(400,'invalid_assignment','The manager and branch must both be active in this salon.');
  const {data,error}=await db.from('salon_branch_assignments').upsert({
    salon_id:g.s.salonId,user_id:parsed.data.userId,branch_id:parsed.data.branchId,
    assigned_by:g.s.userId,active:parsed.data.active
  },{onConflict:'salon_id,branch_id,user_id'}).select('id,user_id,branch_id,active').single();
  if(error) return dbFail(error);
  const {error:auditError}=await db.from('audit_logs').insert({
    actor_id:g.s.userId,salon_id:g.s.salonId,action:parsed.data.active?'branch_assignment.create':'branch_assignment.revoke',
    entity:'salon_branch_assignment',entity_id:data.id,meta:{user_id:data.user_id,branch_id:data.branch_id}
  });
  if(auditError){console.error('[branch-assignments] audit failed:',auditError.message);return fail(500,'audit_failed','Assignment could not be safely audited.');}
  return ok({assignment:data});
}
