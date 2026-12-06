import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';

const createBody = z.object({
  branchId: z.string().uuid(),
  requestType: z.enum(['staffing','cross_branch_support','permanent_transfer','branch_resources','policy_change','incident_escalation','service_improvement','pricing_concern','other']),
  priority: z.enum(['low','normal','high','urgent']).default('normal'),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(1).max(5000)
});
const patchBody = z.object({
  id: z.string().uuid(),
  status: z.enum(['submitted','under_review','awaiting_information','approved','rejected','in_progress','completed']).optional(),
  response: z.string().trim().max(3000).optional(),
  assignedAdminId: z.string().uuid().nullable().optional()
}).refine(v => v.status !== undefined || v.response !== undefined || v.assignedAdminId !== undefined);

export async function GET() {
  const g = await guard('request:submit', { limit: 60 });
  if ('res' in g) return g.res;
  let q = admin().from('manager_requests')
    .select('id,origin_branch_id,submitted_by,assigned_admin_id,request_type,priority,title,description,status,response,created_at,updated_at,salon_branches!manager_requests_branch_fk(name,code)')
    .eq('salon_id', g.s.salonId);
  if (g.s.role === 'manager') q = q.in('origin_branch_id', g.s.branchIds).eq('submitted_by', g.s.userId);
  const { data, error } = await q.order('created_at', { ascending: false }).limit(200);
  if (error) return dbFail(error);
  return ok({ requests: data ?? [] });
}

export async function POST(req: Request) {
  const g = await guard('request:submit', { limit: 20 });
  if ('res' in g) return g.res;
  if (g.s.role !== 'manager') return fail(403, 'forbidden', 'Only managers can submit manager requests.');
  const parsed = createBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_request', 'Provide a valid branch, request type, title and description.');
  if (!g.s.branchIds.includes(parsed.data.branchId)) return fail(403, 'branch_forbidden', 'You can only submit requests for an assigned branch.');
  const db = admin();
  const { data, error } = await db.from('manager_requests').insert({
    salon_id: g.s.salonId, origin_branch_id: parsed.data.branchId, submitted_by: g.s.userId,
    request_type: parsed.data.requestType, priority: parsed.data.priority,
    title: parsed.data.title, description: parsed.data.description
  }).select('id,status,created_at').single();
  if (error) return dbFail(error);
  const { error: auditError } = await db.from('audit_logs').insert({
    actor_id: g.s.userId, salon_id: g.s.salonId, action: 'manager_request.submit',
    entity: 'manager_request', entity_id: data.id,
    meta: { request_type: parsed.data.requestType, priority: parsed.data.priority, branch_id: parsed.data.branchId }
  });
  if (auditError) {
    console.error('[manager-requests] audit insert failed:', auditError.message);
    return fail(500, 'audit_failed', 'The request could not be recorded safely. Please retry.');
  }
  return ok({ request: data }, 201);
}

export async function PATCH(req: Request) {
  const g = await guard('request:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const parsed = patchBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_request', 'Invalid request update.');
  const db = admin();
  const { data: before, error: readError } = await db.from('manager_requests')
    .select('id,status,assigned_admin_id').eq('id', parsed.data.id).eq('salon_id', g.s.salonId).maybeSingle();
  if (readError) return dbFail(readError);
  if (!before) return fail(404, 'not_found', 'Manager request not found.');
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (parsed.data.status !== undefined) patch.status = parsed.data.status;
  if (parsed.data.response !== undefined) patch.response = parsed.data.response || null;
  if (parsed.data.assignedAdminId !== undefined) {
    if (parsed.data.assignedAdminId) {
      const { data: member, error } = await db.from('salon_memberships').select('user_id')
        .eq('salon_id', g.s.salonId).eq('user_id', parsed.data.assignedAdminId).eq('role','admin').eq('active',true).maybeSingle();
      if (error) return dbFail(error);
      if (!member) return fail(400, 'invalid_assignee', 'Assignee must be an active salon admin.');
    }
    patch.assigned_admin_id = parsed.data.assignedAdminId;
  }
  const { data, error } = await db.from('manager_requests').update(patch)
    .eq('id', parsed.data.id).eq('salon_id', g.s.salonId)
    .select('id,status,response,assigned_admin_id,updated_at').single();
  if (error) return dbFail(error);
  const { error: auditError } = await db.from('audit_logs').insert({
    actor_id: g.s.userId, salon_id: g.s.salonId, action: 'manager_request.update',
    entity: 'manager_request', entity_id: data.id, meta: { before, after: data }
  });
  if (auditError) {
    console.error('[manager-requests] audit insert failed:', auditError.message);
    return fail(500, 'audit_failed', 'The request update could not be audited. Contact the owner before retrying.');
  }
  return ok({ request: data });
}
