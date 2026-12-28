import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { authed, fail, ok, dbFail } from '@/lib/api';

const scheduleSchema = z.object({
  userId: z.string().uuid(),
  branchId: z.string().uuid(),
  weekday: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
}).refine(v => v.endTime > v.startTime, { message: 'End time must be after start time.' });

export async function POST(req: Request) {
  const g = await authed();
  if ('res' in g) return g.res;
  if (g.s.role !== 'admin') return fail(403, 'forbidden', 'Only an admin can assign manager and receptionist shifts.');
  const parsed = scheduleSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Choose a valid person, branch, weekday and time range.');
  const v = parsed.data;
  if (!g.s.branchIds.includes(v.branchId)) return fail(403, 'branch_forbidden', 'That branch is outside your salon access.');
  const db = admin();
  const [{ data: branch }, { data: member }, { data: assignment }] = await Promise.all([
    db.from('salon_branches').select('id').eq('id', v.branchId).eq('salon_id', g.s.salonId).eq('active', true).maybeSingle(),
    db.from('salon_memberships').select('role').eq('salon_id', g.s.salonId).eq('user_id', v.userId).eq('active', true).maybeSingle(),
    db.from('salon_branch_assignments').select('id').eq('salon_id', g.s.salonId).eq('branch_id', v.branchId).eq('user_id', v.userId).eq('active', true).maybeSingle()
  ]);
  if (!branch || !member || !['manager', 'receptionist'].includes(member.role) || !assignment) {
    return fail(403, 'invalid_assignment', 'The selected person must have an active manager or receptionist assignment at that branch.');
  }
  const { data, error } = await db.from('workforce_schedules').insert({
    salon_id: g.s.salonId, branch_id: v.branchId, user_id: v.userId,
    weekday: v.weekday, start_time: v.startTime, end_time: v.endTime,
    assigned_by: g.s.userId
  }).select('id').single();
  if (error) {
    if (error.code === '23P01') return fail(409, 'schedule_overlap', 'This shift overlaps another scheduled shift for the same person.');
    if (error.code === '23505') return fail(409, 'schedule_exists', 'This person already has a scheduled shift for that weekday. Remove it before assigning a different branch or time.');
    return dbFail(error);
  }
  return ok({ id: data.id }, 201);
}

export async function DELETE(req: Request) {
  const g = await authed();
  if ('res' in g) return g.res;
  if (g.s.role !== 'admin') return fail(403, 'forbidden', 'Only an admin can remove manager and receptionist shifts.');
  const id = new URL(req.url).searchParams.get('id');
  if (!id || !z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'A valid schedule ID is required.');
  const { error } = await admin().from('workforce_schedules').delete().eq('id', id).eq('salon_id', g.s.salonId);
  if (error) return dbFail(error);
  return ok({ id, deleted: true });
}
