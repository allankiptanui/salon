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
  incidentOccurredAt: z.string().datetime({ offset: true }).optional(),
  idempotencyKey: z.string().uuid()
}).refine(v => v.requestType !== 'incident_escalation' || Boolean(v.incidentCategory), {
  message: 'Select an incident category.', path: ['incidentCategory']
});
const patchBody = z.object({
  id: z.string().uuid(),
  status: z.enum(['submitted','under_review','awaiting_information','approved','rejected','in_progress','completed']).optional(),
  response: z.string().trim().max(3000).optional(),
  assignedAdminId: z.string().uuid().nullable().optional(),
  resolutionSummary: z.string().trim().min(1).max(3000).nullable().optional(),
  expectedUpdatedAt: z.string().datetime({offset:true})
}).refine(v => v.status !== undefined || v.response !== undefined || v.assignedAdminId !== undefined || v.resolutionSummary !== undefined);

export async function GET() {
  const g = await guard('request:submit', { limit: 60 });
  if ('res' in g) return g.res;
  let q = admin().from('manager_requests')
    .select('id,origin_branch_id,submitted_by,assigned_admin_id,request_type,priority,title,description,status,response,incident_category,incident_occurred_at,resolution_summary,resolved_at,closed_by,created_at,updated_at,salon_branches!manager_requests_branch_fk(name,code)')
    .eq('salon_id', g.s.salonId);
  if (g.s.role === 'manager') q = q.in('origin_branch_id', g.s.branchIds).eq('submitted_by', g.s.userId);
  else if (g.s.role === 'admin') q = q.in('status', ['submitted', 'under_review', 'awaiting_information', 'in_progress'])
    .or(`assigned_admin_id.is.null,assigned_admin_id.eq.${g.s.userId}`);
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

  const { data, error } = await admin().rpc('submit_manager_request_for_salon', {
    p_actor: g.s.userId,
    p_salon: g.s.salonId,
    p_branch: parsed.data.branchId,
    p_request_type: parsed.data.requestType,
    p_priority: parsed.data.priority,
    p_title: parsed.data.title,
    p_description: parsed.data.description,
    p_incident_category: parsed.data.requestType === 'incident_escalation' ? parsed.data.incidentCategory ?? null : null,
    p_incident_occurred_at: parsed.data.requestType === 'incident_escalation' ? parsed.data.incidentOccurredAt ?? null : null,
    p_idempotency_key: parsed.data.idempotencyKey
  });
  if (error) {
    const message=String(error.message??'');
    if(message.includes('submit_manager_request_for_salon'))return fail(503,'request_submission_unavailable','The transactional request workflow is awaiting its database update. Contact an administrator before retrying.');
    if(message.includes('idempotency_key_reused'))return fail(409,'idempotency_key_reused','This submission key was already used for different request details. Start a new submission.');
    if(message.includes('idempotency_key_required'))return fail(400,'idempotency_key_required','Refresh the form and submit again.');
    if(message.includes('forbidden')||message.includes('branch_forbidden'))return fail(403,'branch_forbidden','You can only submit requests for an assigned branch.');
    if(message.includes('invalid_branch'))return fail(400,'invalid_branch','Choose an active branch.');
    if(message.includes('incident_category_required'))return fail(400,'incident_category_required','Select an incident category.');
    if(message.includes('invalid_priority')||message.includes('invalid_title')||message.includes('invalid_description')||message.includes('invalid_request_type'))return fail(400,'invalid_request','Check the request details.');
    return dbFail(error);
  }
  return ok({ request: data }, 201);
}

export async function PATCH(req: Request) {
  const g = await guard('request:manage', { limit: 30 });
  if ('res' in g) return g.res;
  if (g.s.role !== 'admin') return fail(403, 'forbidden', 'Only salon admins can manage escalations.');
  const parsed = patchBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_request', parsed.error.issues[0]?.message ?? 'Invalid request update.');

  const { data, error } = await admin().rpc('update_manager_request_for_salon', {
    p_actor: g.s.userId,
    p_salon: g.s.salonId,
    p_request: parsed.data.id,
    p_expected_updated_at: parsed.data.expectedUpdatedAt,
    p_update_status: parsed.data.status !== undefined,
    p_status: parsed.data.status ?? null,
    p_update_response: parsed.data.response !== undefined,
    p_response: parsed.data.response ?? null,
    p_update_assignee: parsed.data.assignedAdminId !== undefined,
    p_assigned_admin: parsed.data.assignedAdminId ?? null,
    p_update_resolution: parsed.data.resolutionSummary !== undefined,
    p_resolution_summary: parsed.data.resolutionSummary ?? null
  });
  if (error) {
    const message=String(error.message??'');
    if(message.includes('update_manager_request_for_salon'))return fail(503,'request_update_unavailable','The transactional request workflow is awaiting its database update. Contact an administrator before retrying.');
    if(message.includes('not_found'))return fail(404,'not_found','Manager request not found.');
    if(message.includes('concurrent_update'))return fail(409,'concurrent_update','This request changed while you were reviewing it. Refresh before applying another update.');
    if(message.includes('resolution_required'))return fail(400,'resolution_required','Add a resolution summary before closing an incident.');
    if(message.includes('invalid_assignee'))return fail(400,'invalid_assignee','Assignee must be an active salon admin or owner.');
    if(message.includes('not_an_incident'))return fail(400,'not_an_incident','Resolution summaries are only available for incident escalations.');
    if(message.includes('invalid_status'))return fail(400,'invalid_status','Choose a valid request status.');
    if(message.includes('forbidden'))return fail(403,'forbidden','Only an authorised salon admin can update requests.');
    return dbFail(error);
  }
  return ok({ request: data });
}
