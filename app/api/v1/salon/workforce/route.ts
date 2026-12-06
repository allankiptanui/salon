import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['clock_in','clock_out']) }),
  z.object({ action: z.literal('overtime_request'), minutes: z.number().int().min(1).max(720), reason: z.string().trim().min(8).max(500), timeEntryId: z.string().uuid().optional() }),
  z.object({ action: z.literal('overtime_review'), requestId: z.string().uuid(), decision: z.enum(['approved','rejected','needs_admin_approval']), note: z.string().trim().max(500).default('') })
]);

export async function POST(req: Request) {
  const g = await authed();
  if ('res' in g) return g.res;
  const body = actionSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid', 'Invalid workforce action.');
  const db = admin();
  if (body.data.action === 'clock_in' || body.data.action === 'clock_out') {
    if (g.s.role !== 'staff') return fail(403, 'forbidden', 'Only a stylist can clock their own shift from this screen.');
    const { data, error } = await db.rpc('record_staff_time_for_salon', {
      p_actor: g.s.userId, p_salon: g.s.salonId, p_staff: g.s.userId,
      p_branch: g.s.branchId, p_action: body.data.action, p_reason: null
    });
    if (error) return dbFail(error);
    return ok({ id: data, action: body.data.action });
  }
  if (body.data.action === 'overtime_request') {
    if (g.s.role !== 'staff') return fail(403, 'forbidden', 'Overtime requests must be submitted by the staff member.');
    const { data, error } = await db.rpc('submit_staff_overtime_for_salon', {
      p_actor: g.s.userId, p_salon: g.s.salonId, p_branch: g.s.branchId,
      p_minutes: body.data.minutes, p_reason: body.data.reason, p_time_entry: body.data.timeEntryId ?? null
    });
    if (error) return dbFail(error);
    return ok({ id: data, status: 'pending' });
  }
  if (!['manager','admin'].includes(g.s.role)) return fail(403, 'forbidden', 'Only managers or admins can review overtime.');
  const { error } = await db.rpc('review_staff_overtime_for_salon', {
    p_actor: g.s.userId, p_salon: g.s.salonId, p_request: body.data.requestId,
    p_decision: body.data.decision, p_note: body.data.note
  });
  if (error) return dbFail(error);
  return ok({ id: body.data.requestId, status: body.data.decision });
}
