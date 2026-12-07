import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';

const incidentCategories = ['customer_safety','staff_safety','property_damage','cash_discrepancy','service_quality','data_privacy','system_outage','harassment','security','other'] as const;
const createBody = z.object({
  branchId: z.string().uuid(),
  requestType: z.enum(['staffing','cross_branch_support','permanent_transfer','branch_resources','policy_change','incident_escalation','service_improvement','pricing_concern','other']),
  priority: z.enum(['low','normal','high','urgent']).default('normal'),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(1).max(5000),
  incidentCategory: z.enum(incidentCategories).optional(),
  incidentOccurredAt: z.string().datetime({ offset: true }).optional()
}).refine(v => v.requestType !== 'incident_escalation' || Boolean(v.incidentCategory), {
  message: 'Select an incident category.', path: ['incidentCategory']
});
const patchBody = z.object({
  id: z.string().uuid(),
  status: z.enum(['submitted','under_review','awaiting_information','approved','rejected','in_progress','completed']).optional(),
  response: z.string().trim().max(3000).optional(),
  assignedAdminId: z.string().uuid().nullable().optional(),
  resolutionSummary: z.string().trim().min(1).max(3000).nullable().optional()
}).refine(v => v.status !== undefined || v.response !== undefined || v.assignedAdminId !== undefined || v.resolutionSummary !== undefined);

export async function GET() {
  const g = await guard('request:submit', { limit: 60 });
  if ('res' in g) return g.res;
  let q = admin().from('manager_requests')
    .select('id,origin_branch_id,submitted_by,assigned_admin_id,request_type,priority,title,description,status,response,incident_category,incident_occurred_at,resolution_summary,resolved_at,closed_by,created_at,updated_at,salon_branches!manager_requests_branch_fk(name,code)')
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
  if (!parsed.success) return fail(400, 'invalid_request', parsed.error.issues[0]?.message ?? 'Provide a valid request.');
  if (!g.s.branchIds.includes(parsed.data.branchId)) return fail(403, 'branch_forbidden', 'You can only submit requests for an assigned branch.');
  const db = admin();
  const { data, error } = await db.from('manager_requests').insert({
    salon_id: g.s.salonId, origin_branch_id: parsed.data.branchId, submitted_by: g.s.userId,
    request_type: parsed.data.requestType, priority: parsed.data.priority,
    title: parsed.data.title, description: parsed.data.description,
    incident_category: parsed.data.requestType === 'incident_escalation' ? parsed.data.incidentCategory : null,
    incident_occurred_at: parsed.data.requestType === 'incident_escalation' ? parsed.data.incidentOccurredAt ?? null : null
  }).select('id,status,created_at').single();
  if (error) return dbFail(error);
  const { error: auditError } = await db.from('audit_logs').insert({
    actor_id: g.s.userId, salon_id: g.s.salonId, action: 'manager_request.submit',
    entity: 'manager_request', entity_id: data.id,
    meta: { request_type: parsed.data.requestType, priority: parsed.data.priority, branch_id: parsed.data.branchId, incident_category: parsed.data.incidentCategory ?? null }
  });
  if (auditError) {
    console.error('[manager-requests] audit insert failed:', auditError.message);
    return fail(500, 'audit_failed', 'The request could not be recorded safely. Please contact an administrator.');
  }
  return ok({ request: data }, 201);
}

export async function PATCH(req: Request) {
  const g = await guard('request:manage', { limit: 30 });
  if ('res' in g) return g.res;
  if (!['admin','owner'].includes(g.s.role)) return fail(403, 'forbidden', 'Only salon admins can manage escalations.');
  const parsed = patchBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_request', parsed.error.issues[0]?.message ?? 'Invalid request update.');
  const db = admin();
  const { data: before, error: readError } = await db.from('manager_requests')
    .select('id,status,assigned_admin_id,request_type,resolution_summary,updated_at').eq('id', parsed.data.id).eq('salon_id', g.s.salonId).maybeSingle();
  if (readError) return dbFail(readError);
  if (!before) return fail(404, 'not_found', 'Manager request not found.');
  if (parsed.data.resolutionSummary !== undefined && before.request_type !== 'incident_escalation') {
    return fail(400, 'not_an_incident', 'Resolution summaries are only available for incident escalations.');
  }
  const effectiveResolution = parsed.data.resolutionSummary !== undefined
    ? parsed.data.resolutionSummary?.trim()
    : before.resolution_summary?.trim();
  if (parsed.data.status === 'completed' && before.request_type === 'incident_escalation' && !effectiveResolution) {
    return fail(400, 'resolution_required', 'Add a resolution summary before closing an incident.');
  }
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (parsed.data.status !== undefined) patch.status = parsed.data.status;
  if (parsed.data.response !== undefined) patch.response = parsed.data.response || null;
  if (parsed.data.resolutionSummary !== undefined) patch.resolution_summary = parsed.data.resolutionSummary || null;
  if (parsed.data.status === 'completed' && before.request_type === 'incident_escalation' && before.status !== 'completed') {
    patch.resolved_at = new Date().toISOString();
    patch.closed_by = g.s.userId;
  } else if (parsed.data.status && parsed.data.status !== 'completed') {
    patch.resolved_at = null;
    patch.closed_by = null;
  }
  if (parsed.data.assignedAdminId !== undefined) {
    if (parsed.data.assignedAdminId) {
      const { data: member, error } = await db.from('salon_memberships').select('user_id')
        .eq('salon_id', g.s.salonId).eq('user_id', parsed.data.assignedAdminId).in('role',['admin','owner']).eq('active',true).maybeSingle();
      if (error) return dbFail(error);
      if (!member) return fail(400, 'invalid_assignee', 'Assignee must be an active salon admin or owner.');
    }
    patch.assigned_admin_id = parsed.data.assignedAdminId;
  }
  const { data, error } = await db.from('manager_requests').update(patch)
    .eq('id', parsed.data.id).eq('salon_id', g.s.salonId).eq('updated_at',before.updated_at)
    .select('id,status,response,assigned_admin_id,resolution_summary,resolved_at,closed_by,updated_at').maybeSingle();
  if (error) return dbFail(error);
  if (!data) return fail(409,'concurrent_update','This request changed while you were reviewing it. Refresh before applying another update.');
  const { error: auditError } = await db.from('audit_logs').insert({
    actor_id: g.s.userId, salon_id: g.s.salonId, action: 'manager_request.update',
    entity: 'manager_request', entity_id: data.id, meta: { before, after: data }
  });
  if (auditError) {
    console.error('[manager-requests] audit insert failed:', auditError.message);
    return fail(500, 'audit_failed', 'The update could not be audited. Contact the owner before retrying.');
  }
  return ok({ request: data });
}
