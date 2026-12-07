import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const updateSchema = z.object({
  id: z.string().uuid(),
  action: z.enum(['call','return_to_queue','left','cancel'])
});

export async function GET(req: Request) {
  const g = await authed(60);
  if ('res' in g) return g.res;
  if (!['receptionist','manager','admin'].includes(g.s.role)) return fail(403, 'forbidden', 'Queue access is limited to reception and management.');
  const requested = new URL(req.url).searchParams.get('branch');
  const branchId = requested && g.s.branchIds.includes(requested) ? requested : null;
  if (requested && !branchId) return fail(403, 'branch_forbidden', 'You cannot view this branch queue.');
  const db = admin();
  const expiryBranches: (string | null)[] = branchId ? [branchId] : g.s.role === 'admin' ? [null] : g.s.branchIds;
  for (const expiryBranch of expiryBranches) {
    const { error: expiryError } = await db.rpc('expire_walkin_appointment_offers', { p_salon: g.s.salonId, p_branch: expiryBranch });
    if (expiryError) return dbFail(expiryError);
  }
  let query = db.from('walk_in_queue_entries')
    .select('id,branch_id,queue_date,queue_number,customer_name,recipient_name,phone_e164,email,service_id,recipient_age,price_snapshot,currency,status,checked_in_at,appointment_id,salon_branches!walk_in_queue_branch_salon_fk(name),salon_services!walk_in_queue_service_fk(name)')
    .eq('salon_id', g.s.salonId)
    .in('status', ['waiting','called','offered'])
    .order('checked_in_at', { ascending: true }).limit(200);
  if (branchId) query = query.eq('branch_id', branchId);
  else if (g.s.role !== 'admin') query = query.in('branch_id', g.s.branchIds);
  const { data, error } = await query;
  if (error) return dbFail(error);
  const positionByBranchDay = new Map<string, number>();
  return ok((data ?? []).map((entry: any) => {
    const key = `${entry.branch_id}:${entry.queue_date}`;
    const position = (positionByBranchDay.get(key) ?? 0) + 1;
    positionByBranchDay.set(key, position);
    return ({
    id: entry.id,
    branchId: entry.branch_id,
    branch: entry.salon_branches?.name ?? 'Branch',
    queueNumber: `W-${String(entry.queue_number).padStart(3, '0')}`,
    customerName: entry.customer_name,
    recipientName: entry.recipient_name,
    phone: entry.phone_e164,
    email: entry.email,
    service: entry.salon_services?.name ?? 'Service',
    age: entry.recipient_age,
    price: entry.price_snapshot,
    currency: entry.currency,
    status: entry.status,
    checkedInAt: entry.checked_in_at,
    appointmentId: entry.appointment_id,
    position
    });
  }));
}

export async function PATCH(req: Request) {
  const g = await authed(30);
  if ('res' in g) return g.res;
  if (!['receptionist','manager','admin'].includes(g.s.role)) return fail(403, 'forbidden', 'Queue access is limited to reception and management.');
  const parsed = updateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Choose a valid queue action.');
  const db = admin();
  const { data: entry, error } = await db.from('walk_in_queue_entries')
    .select('id,branch_id,status,customer_id,queue_number,salon_id')
    .eq('id', parsed.data.id).eq('salon_id', g.s.salonId).maybeSingle();
  if (error) return dbFail(error);
  if (!entry) return fail(404, 'queue_entry_not_found', 'Queue entry not found.');
  if (!g.s.branchIds.includes(entry.branch_id)) return fail(403, 'branch_forbidden', 'You cannot update this branch queue.');

  const transitions: Record<string, string[]> = {
    call: ['waiting'],
    return_to_queue: ['called','offered'],
    left: ['waiting','called','offered'],
    cancel: ['waiting','called','offered']
  };
  if (!transitions[parsed.data.action].includes(entry.status)) return fail(409, 'invalid_queue_transition', 'That queue entry can no longer be changed using this action.');
  const nextStatus = parsed.data.action === 'call' ? 'called'
    : parsed.data.action === 'return_to_queue' ? 'waiting'
    : parsed.data.action === 'left' ? 'left' : 'cancelled';
  const now = new Date().toISOString();
  const { data: updated, error: updateError } = await db.from('walk_in_queue_entries').update({
    status: nextStatus,
    ...(parsed.data.action === 'call' ? { called_at: now } : {}),
    updated_at: now
  }).eq('id', entry.id).eq('salon_id', g.s.salonId).eq('status', entry.status)
    .select('id').maybeSingle();
  if (updateError) return dbFail(updateError);
  if (!updated) return fail(409, 'queue_entry_changed', 'This queue entry was updated by another team member. Refresh and try again.');

  if (entry.status === 'offered' && ['return_to_queue','left','cancel'].includes(parsed.data.action)) {
    const { data: holds } = await db.from('appointment_slot_holds').select('id')
      .eq('queue_entry_id', entry.id).eq('salon_id', g.s.salonId).eq('status','held');
    if (holds?.length) await db.from('appointment_slot_holds').update({ status: 'released', updated_at: now })
      .in('id', holds.map((hold: any) => hold.id)).eq('salon_id', g.s.salonId);
    await db.from('walk_in_booking_invites').update({ expires_at: now })
      .eq('queue_entry_id', entry.id).eq('salon_id', g.s.salonId).is('consumed_at', null);
  }

  const { error: auditError } = await db.from('audit_logs').insert({
    actor_id: g.s.userId, salon_id: g.s.salonId,
    action: `walk_in_queue.${parsed.data.action}`, entity: 'walk_in_queue_entry',
    entity_id: entry.id, meta: { branch_id: entry.branch_id, from: entry.status, to: nextStatus }
  });
  if (auditError) console.error('[queue] audit insert failed:', auditError.message);
  if (entry.customer_id) {
    const { error: notificationError } = await db.from('notifications').insert({
      user_id: entry.customer_id, salon_id: g.s.salonId,
      title: parsed.data.action === 'call' ? 'Reception is calling you' : 'Queue status updated',
      body: parsed.data.action === 'call' ? 'Please return to reception. Your queue number has been called.' : `Your queue status is now ${nextStatus.replaceAll('_',' ')}.`
    });
    if (notificationError) console.error('[queue] customer notification failed:', notificationError.message);
  }
  return ok({ id: entry.id, status: nextStatus });
}
