import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const schema = z.object({ queueEntryId: z.string().uuid() });
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export async function POST(req: Request) {
  const g = await authed(10);
  if ('res' in g) return g.res;
  if (!['receptionist','manager','admin'].includes(g.s.role)) {
    return fail(403, 'forbidden', 'Only reception and management can reissue booking invitations.');
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Choose a valid queue entry.');
  const db = admin();
  const { data: entry, error: entryError } = await db.from('walk_in_queue_entries')
    .select('id,branch_id,status,appointment_id').eq('id',parsed.data.queueEntryId)
    .eq('salon_id',g.s.salonId).maybeSingle();
  if (entryError) return dbFail(entryError);
  if (!entry) return fail(404, 'queue_entry_not_found', 'Queue entry not found.');
  if (!g.s.branchIds.includes(entry.branch_id)) return fail(403, 'branch_forbidden', 'You cannot manage invitations in this branch.');
  if (entry.status !== 'offered' || entry.appointment_id) {
    return fail(409, 'invalid_queue_transition', 'Only an unaccepted active offer can be reissued.');
  }

  const token = randomBytes(32).toString('base64url');
  const { data, error } = await db.rpc('reissue_walkin_booking_invite', {
    p_actor: g.s.userId,
    p_salon: g.s.salonId,
    p_queue_entry: entry.id,
    p_invite_token_hash: sha256(token)
  });
  if (error) {
    const message = String(error.message ?? '');
    if (message.includes('slot_hold_expired')) return fail(410, 'offer_expired', 'This appointment offer has expired. Return the customer to the queue and prepare another offer.');
    if (message.includes('invalid_queue_transition')) return fail(409, 'invalid_queue_transition', 'This offer is no longer available to reissue.');
    if (message.includes('forbidden')) return fail(403, 'branch_forbidden', 'You cannot manage invitations in this branch.');
    return dbFail(error);
  }
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
  return ok({
    ...data,
    invitationUrl: new URL(`/continue-booking/${token}`,baseUrl).toString()
  },201);
}
