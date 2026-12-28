import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';
import { queuePositions } from '@/lib/salon/queue';
import { nairobiToday } from '@/lib/salon/dates';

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
    .select('id,branch_id,queue_date,queue_number,customer_name,recipient_name,phone_e164,service_id,recipient_age,price_snapshot,currency,status,checked_in_at,appointment_id,salon_branches!walk_in_queue_branch_salon_fk(name),salon_services!walk_in_queue_service_fk(name)')
    .eq('salon_id', g.s.salonId)
    .eq('queue_date', nairobiToday())
    .in('status', ['waiting','called','offered'])
    .order('queue_date', { ascending: true }).order('queue_number', { ascending: true }).limit(200);
  if (branchId) query = query.eq('branch_id', branchId);
  else if (g.s.role !== 'admin') query = query.in('branch_id', g.s.branchIds);
  const { data, error } = await query;
  if (error) return dbFail(error);
  const positionValues = queuePositions((data ?? []) as any[]);
  return ok((data ?? []).map((entry: any, index: number) => {
    const position = positionValues[index];
    return ({
    id: entry.id,
    branchId: entry.branch_id,
    branch: entry.salon_branches?.name ?? 'Branch',
    queueNumber: `W-${String(entry.queue_number).padStart(3, '0')}`,
    customerName: entry.customer_name,
    recipientName: entry.recipient_name,
    phone: entry.phone_e164,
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

  const { data, error } = await admin().rpc('transition_walkin_queue_entry', {
    p_actor: g.s.userId,
    p_salon: g.s.salonId,
    p_queue_entry: parsed.data.id,
    p_action: parsed.data.action
  });

  if (error) {
    const message = String(error.message ?? '');
    if (message.includes('transition_walkin_queue_entry')) return fail(503, 'queue_transition_unavailable', 'The queue integrity update is pending. Queue status changes are temporarily unavailable; contact an administrator.');
    if (message.includes('forbidden')) return fail(403, 'branch_forbidden', 'You cannot update this branch queue.');
    if (message.includes('queue_entry_not_found')) return fail(404, 'queue_entry_not_found', 'Queue entry not found.');
    if (message.includes('invalid_queue_transition')) return fail(409, 'invalid_queue_transition', 'That queue entry can no longer be changed using this action.');
    if (message.includes('invalid_queue_action')) return fail(400, 'invalid', 'Choose a valid queue action.');
    return dbFail(error);
  }

  return ok(data);
}
