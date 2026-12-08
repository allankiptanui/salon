import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';

const bodySchema = z.object({
  userId: z.string().uuid(),
  branchIds: z.array(z.string().uuid()).max(20).default([]),
  active: z.boolean().default(true)
}).strict().refine(value => !value.active || value.branchIds.length > 0, { message: 'Select at least one branch when access is active.' });

export async function POST(req: Request) {
  const g = await guard('user:manage', { limit: 20 });
  if ('res' in g) return g.res;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_receptionist_access', 'Select an account and at least one active branch.');
  const db = admin();
  const { error } = await db.rpc('provision_receptionist_access', {
    p_actor: g.s.userId,
    p_salon: g.s.salonId,
    p_user: parsed.data.userId,
    p_branch_ids: [...new Set(parsed.data.branchIds)],
    p_active: parsed.data.active
  });
  if (error) {
    if (error.message.includes('invalid_branches')) return fail(400, 'invalid_branches', 'One or more selected branches are inactive or do not belong to this salon.');
    if (error.message.includes('not_found')) return fail(404, 'account_not_found', 'Select an existing account belonging to this salon.');
    if (error.message.includes('authority_required')) return fail(403, 'authority_required', 'Owner and admin accounts cannot be converted into receptionists.');
    if (error.message.includes('cannot_change_self')) return fail(409, 'cannot_change_self', 'You cannot change your own access.');
    if (error.message.includes('has_future_appointments')) return fail(409, 'staff_has_future_appointments', 'Resolve or reassign the stylist’s upcoming appointments before converting this account to receptionist.');
    if (error.message.includes('not_receptionist')) return fail(409, 'not_receptionist', 'This account does not currently have the receptionist role.');
    return dbFail(error);
  }
  return ok({ userId: parsed.data.userId, role: parsed.data.active ? 'receptionist' : 'customer', branchIds: parsed.data.active ? [...new Set(parsed.data.branchIds)] : [], active: parsed.data.active, salonAccessPreserved: !parsed.data.active });
}
