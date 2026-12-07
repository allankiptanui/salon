import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { encryptGuestNotificationPayload } from '@/lib/notifications/guest-payload';
import { fail, ok, authed, dbFail } from '@/lib/api';

const schema = z.object({
  queueEntryId: z.string().uuid(),
  staffId: z.string().uuid(),
  startsAt: z.string().datetime({ offset: true })
});
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export async function POST(req: Request) {
  const g = await authed(10);
  if ('res' in g) return g.res;
  if (!['receptionist','manager','admin'].includes(g.s.role)) return fail(403, 'forbidden', 'Only reception and management can offer queue appointments.');
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_offer', 'Select a queue entry, qualified stylist and available appointment time.');
  const db = admin();
  const { data: entry, error } = await db.from('walk_in_queue_entries')
    .select('id,branch_id,status').eq('id', parsed.data.queueEntryId).eq('salon_id', g.s.salonId).maybeSingle();
  if (error) return dbFail(error);
  if (!entry) return fail(404, 'queue_entry_not_found', 'Queue entry not found.');
  if (!g.s.branchIds.includes(entry.branch_id)) return fail(403, 'branch_forbidden', 'You cannot offer appointments in this branch.');
  if (!['waiting','called'].includes(entry.status)) return fail(409, 'invalid_queue_transition', 'This queue entry is not ready for an appointment offer.');

  const token = randomBytes(32).toString('base64url');
  const { data, error: offerError } = await db.rpc('create_walkin_appointment_offer', {
    p_actor: g.s.userId,
    p_salon: g.s.salonId,
    p_branch: entry.branch_id,
    p_queue_entry: entry.id,
    p_staff: parsed.data.staffId,
    p_start: parsed.data.startsAt,
    p_invite_token_hash: sha256(token)
  });
  if (offerError) {
    const message = String(offerError.message ?? '');
    if (message.includes('slot_unavailable') || message.includes('slot_held')) return fail(409, 'slot_unavailable', 'That stylist/time is no longer available. Choose another slot.');
    if (message.includes('stylist_unavailable') || message.includes('stylist_service_unavailable')) return fail(409, 'stylist_unavailable', 'The selected stylist is not eligible for this service at this branch.');
    if (message.includes('invalid_queue_transition')) return fail(409, 'invalid_queue_transition', 'This queue entry has already changed.');
    if (message.includes('forbidden')) return fail(403, 'branch_forbidden', 'You cannot offer appointments in this branch.');
    return dbFail(offerError);
  }
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
  const invitationUrl = new URL(`/continue-booking/${token}`, baseUrl).toString();
  let notificationQueued = false;
  const { data: contact, error: contactError } = await db.from('walk_in_queue_entries')
    .select('customer_name,recipient_name,phone_e164,email,notification_channel,transactional_contact_consent,price_snapshot,currency,service_id,branch_id')
    .eq('id', entry.id).eq('salon_id', g.s.salonId).maybeSingle();
  if (contactError) console.error('[queue-offer] contact lookup failed:', contactError.message);
  if (contact?.transactional_contact_consent && contact.notification_channel !== 'none') {
    const [{ data: service }, { data: branch }, { data: stylist }] = await Promise.all([
      db.from('salon_services').select('name').eq('id', contact.service_id).maybeSingle(),
      db.from('salon_branches').select('name').eq('id', contact.branch_id).maybeSingle(),
      db.from('profiles').select('full_name').eq('id', parsed.data.staffId).maybeSingle()
    ]);
    const channel = contact.notification_channel as 'sms'|'whatsapp'|'email';
    const destination = channel === 'email' ? contact.email : contact.phone_e164;
    if (destination) {
      try {
        const payload = encryptGuestNotificationPayload({
          to: destination,
          title: 'Your salon appointment offer',
          body: `Hello ${contact.customer_name}. We have an appointment offer for ${contact.recipient_name}: ${service?.name ?? 'your service'} at ${branch?.name ?? 'the salon'} with ${stylist?.full_name ?? 'your stylist'} on ${new Date(parsed.data.startsAt).toLocaleString('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'})}. Price: KES ${Number(contact.price_snapshot).toLocaleString()}. This offer expires at ${new Date(data.expires_at).toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Nairobi'})}. Review and continue securely: ${invitationUrl}`
        });
        const { error: jobError } = await db.from('guest_notification_delivery_jobs').insert({
          salon_id: g.s.salonId, queue_entry_id: entry.id, invitation_id: data.invite_id,
          channel, payload_ciphertext: payload.ciphertext, payload_iv: payload.iv, payload_tag: payload.tag,
          idempotency_key: `walkin-offer:${data.invite_id}:${channel}`
        });
        if (jobError) console.error('[queue-offer] guest notification queue failed:', jobError.message);
        else notificationQueued = true;
      } catch (payloadError) {
        console.error('[queue-offer] guest notification encryption failed:', payloadError);
      }
    }
  }
  return ok({ ...data, invitationUrl, notificationQueued }, 201);
}
