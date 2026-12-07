import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { authed, fail, ok, dbFail } from '@/lib/api';

const memberInput = z.object({
  displayName: z.string().trim().min(2).max(80),
  dateOfBirth: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/).nullable(),
  relationship: z.enum(['child', 'dependent', 'other']),
  guardianConsent: z.literal(true)
});
const updateInput = memberInput.omit({ guardianConsent: true }).extend({ id: z.string().uuid() });

function validDateOfBirth(value: string | null) {
  if (!value) return true;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    && parsed.getTime() <= Date.now();
}

export async function GET() {
  const g = await authed(30);
  if ('res' in g) return g.res;
  if (g.s.role !== 'customer') return fail(403, 'forbidden', 'Only customers can manage their family profiles.');
  const { data, error } = await admin().from('customer_family_members')
    .select('id,display_name,date_of_birth,relationship,active,guardian_consent_at,created_at,updated_at')
    .eq('salon_id', g.s.salonId).eq('guardian_user_id', g.s.userId)
    .eq('active', true).order('created_at', { ascending: true });
  if (error) return dbFail(error);
  return ok(data ?? []);
}

export async function POST(req: Request) {
  const g = await authed(20);
  if ('res' in g) return g.res;
  if (g.s.role !== 'customer') return fail(403, 'forbidden', 'Only customers can manage their family profiles.');
  const parsed = memberInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_family_member', 'Enter a valid name, date of birth and relationship, and confirm guardian consent.');
  if (!validDateOfBirth(parsed.data.dateOfBirth)) return fail(400, 'invalid_date_of_birth', 'Date of birth must be a valid date that is not in the future.');
  const db = admin();
  const { data, error } = await db.from('customer_family_members').insert({
    salon_id: g.s.salonId,
    guardian_user_id: g.s.userId,
    display_name: parsed.data.displayName,
    date_of_birth: parsed.data.dateOfBirth,
    relationship: parsed.data.relationship,
    guardian_consent_at: new Date().toISOString()
  }).select('id,display_name,date_of_birth,relationship,active,guardian_consent_at,created_at,updated_at').single();
  if (error) return dbFail(error);
  await db.from('audit_logs').insert({
    actor_id: g.s.userId, salon_id: g.s.salonId, action: 'customer.family_member_created',
    entity: 'customer_family_member', entity_id: data.id,
    meta: { relationship: data.relationship, has_date_of_birth: Boolean(data.date_of_birth) }
  });
  return ok(data, 201);
}

export async function PATCH(req: Request) {
  const g = await authed(20);
  if ('res' in g) return g.res;
  if (g.s.role !== 'customer') return fail(403, 'forbidden', 'Only customers can manage their family profiles.');
  const parsed = updateInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_family_member', 'Check the family member details and try again.');
  if (!validDateOfBirth(parsed.data.dateOfBirth)) return fail(400, 'invalid_date_of_birth', 'Date of birth must be a valid date that is not in the future.');
  const { id, ...input } = parsed.data;
  const db = admin();
  const { data, error } = await db.from('customer_family_members').update({
    display_name: input.displayName,
    date_of_birth: input.dateOfBirth,
    relationship: input.relationship,
    updated_at: new Date().toISOString()
  }).eq('id', id).eq('salon_id', g.s.salonId).eq('guardian_user_id', g.s.userId).eq('active', true)
    .select('id,display_name,date_of_birth,relationship,active,guardian_consent_at,created_at,updated_at').maybeSingle();
  if (error) return dbFail(error);
  if (!data) return fail(404, 'family_member_not_found', 'That family profile was not found.');
  await db.from('audit_logs').insert({
    actor_id: g.s.userId, salon_id: g.s.salonId, action: 'customer.family_member_updated',
    entity: 'customer_family_member', entity_id: id,
    meta: { relationship: data.relationship, has_date_of_birth: Boolean(data.date_of_birth) }
  });
  return ok(data);
}

export async function DELETE(req: Request) {
  const g = await authed(20);
  if ('res' in g) return g.res;
  if (g.s.role !== 'customer') return fail(403, 'forbidden', 'Only customers can manage their family profiles.');
  const parsed = z.object({ id: z.string().uuid() }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_family_member', 'Choose a valid family profile.');
  const { data, error } = await admin().from('customer_family_members')
    .update({ active: false, updated_at: new Date().toISOString() })
    .eq('id', parsed.data.id).eq('salon_id', g.s.salonId)
    .eq('guardian_user_id', g.s.userId).eq('active', true)
    .select('id').maybeSingle();
  if (error) return dbFail(error);
  if (!data) return fail(404, 'family_member_not_found', 'That family profile was not found.');
  await admin().from('audit_logs').insert({
    actor_id: g.s.userId, salon_id: g.s.salonId, action: 'customer.family_member_deactivated',
    entity: 'customer_family_member', entity_id: data.id, meta: {}
  });
  return ok({ id: data.id, active: false });
}
