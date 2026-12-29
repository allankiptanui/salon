import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { authed, fail, ok, dbFail } from '@/lib/api';
import { mapWorkforceScheduleRpcError } from '@/lib/workforce-schedule-errors';

const scheduleSchema = z.object({
  userId: z.string().uuid(),
  branchId: z.string().uuid(),
  weekday: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
}).refine(v => v.endTime > v.startTime, { message: 'End time must be after start time.' });

const idempotencyKey = (req: Request) => {
  const value = req.headers.get('Idempotency-Key')?.trim() ?? '';
  return value.length >= 8 && value.length <= 100 ? value : null;
};

export async function POST(req: Request) {
  const g = await authed();
  if ('res' in g) return g.res;
  if (g.s.role !== 'admin') return fail(403, 'forbidden', 'Only an admin can assign manager and receptionist shifts.');
  const key = idempotencyKey(req);
  if (!key) return fail(400, 'idempotency_key_required', 'Send an Idempotency-Key header between 8 and 100 characters.');
  const parsed = scheduleSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Choose a valid person, branch, weekday and time range.');
  const v = parsed.data;
  if (!g.s.branchIds.includes(v.branchId)) return fail(403, 'branch_forbidden', 'That branch is outside your salon access.');

  const { data, error } = await admin().rpc('manage_workforce_schedule_for_salon', {
    p_actor: g.s.userId,
    p_salon: g.s.salonId,
    p_action: 'create',
    p_idempotency_key: key,
    p_user_id: v.userId,
    p_branch_id: v.branchId,
    p_weekday: v.weekday,
    p_start_time: v.startTime,
    p_end_time: v.endTime,
    p_schedule_id: null
  });
  if (error) {
    const mapped = mapWorkforceScheduleRpcError(error);
    if (mapped) return fail(mapped.status, mapped.code, mapped.message);
    return dbFail(error);
  }
  return ok({ id: data }, 201);
}

export async function DELETE(req: Request) {
  const g = await authed();
  if ('res' in g) return g.res;
  if (g.s.role !== 'admin') return fail(403, 'forbidden', 'Only an admin can remove manager and receptionist shifts.');
  const key = idempotencyKey(req);
  if (!key) return fail(400, 'idempotency_key_required', 'Send an Idempotency-Key header between 8 and 100 characters.');
  const id = new URL(req.url).searchParams.get('id');
  if (!id || !z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'A valid schedule ID is required.');
  const { data, error } = await admin().rpc('manage_workforce_schedule_for_salon', {
    p_actor: g.s.userId,
    p_salon: g.s.salonId,
    p_action: 'delete',
    p_idempotency_key: key,
    p_user_id: null,
    p_branch_id: null,
    p_weekday: null,
    p_start_time: null,
    p_end_time: null,
    p_schedule_id: id
  });
  if (error) {
    const mapped = mapWorkforceScheduleRpcError(error);
    if (mapped) return fail(mapped.status, mapped.code, mapped.message);
    return dbFail(error);
  }
  // A retry with the same key returns the original ID from the operation ledger.
  return ok({ id: data, deleted: true });
}
