import { createHash } from 'node:crypto';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, dbFail } from '@/lib/api';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export async function POST(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return fail(404, 'invite_not_found', 'This booking invitation is invalid or expired.');
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const actor = claimsData?.claims?.sub as string | undefined;
  if (!actor) return fail(401, 'unauthorized', 'Sign in or create a customer account to continue.');
  const db = admin();
  const { data: profile, error: profileError } = await db.from('profiles')
    .select('role,suspended_at,deleted_at').eq('id', actor).maybeSingle();
  if (profileError) return dbFail(profileError);
  if (!profile || profile.role !== 'customer' || profile.suspended_at || profile.deleted_at) {
    return fail(403, 'customer_account_required', 'Use a customer account to accept this booking invitation.');
  }
  const tokenHash = sha256(token);
  const { data: invite, error: inviteError } = await db.from('walk_in_booking_invites')
    .select('salon_id,queue_entry_id,claimed_by,expires_at,consumed_at').eq('token_hash', tokenHash).maybeSingle();
  if (inviteError) return dbFail(inviteError);
  if (!invite) return fail(404, 'invite_not_found', 'This booking invitation is invalid or expired.');
  if (invite.consumed_at) {
    if (invite.claimed_by === actor) {
      const { data: existing, error: existingError } = await db.from('walk_in_queue_entries')
        .select('appointment_id').eq('id', invite.queue_entry_id).eq('salon_id', invite.salon_id).maybeSingle();
      if (existingError) return dbFail(existingError);
      if (existing?.appointment_id) return ok({ appointmentId: existing.appointment_id, status: 'pending_deposit', alreadyAccepted: true });
    }
    return fail(409, 'invite_already_used', 'This booking invitation has already been used.');
  }
  if (new Date(invite.expires_at).getTime() <= Date.now()) return fail(410, 'invite_expired', 'This booking invitation has expired. Please ask reception to offer another time.');

  const { data: appointmentId, error } = await db.rpc('accept_walkin_booking_invite', {
    p_actor: actor,
    p_token_hash: tokenHash
  });
  if (error) {
    const message = String(error.message ?? '');
    if (message.includes('invite_expired') || message.includes('slot_hold_expired')) return fail(410, 'invite_expired', 'This booking invitation has expired. Please ask reception to offer another time.');
    if (message.includes('invite_already_used')) return fail(409, 'invite_already_used', 'This booking invitation has already been used.');
    if (message.includes('slot_unavailable')) return fail(409, 'slot_unavailable', 'That time is no longer available. Please ask reception for another option.');
    if (message.includes('customer_account_required')) return fail(403, 'customer_account_required', 'Use a customer account to accept this invitation.');
    return dbFail(error);
  }
  return ok({ appointmentId, status: 'pending_deposit' }, 201);
}
