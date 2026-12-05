import { admin } from '@/lib/supabase/admin';
import { ok, fail, authed } from '@/lib/api';
import { profileBody } from '@/lib/salon-schemas';
import { normalizeKePhone } from '@/lib/salon/phone';

// Update my own name and phone. Role/email can never be changed here.
export async function PATCH(req: Request) {
  const g = await authed(20);
  if ('res' in g) return g.res;
  const body = profileBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid', 'Please enter your name.');
  let phone: string | null = null;
  if (body.data.phone) {
    phone = normalizeKePhone(body.data.phone);
    if (!phone) return fail(400, 'bad_phone', 'Phone must look like 0712 345 678.');
  }
  const { error } = await admin().from('profiles').update({ full_name: body.data.fullName, phone }).eq('id', g.s.userId);
  if (error) return fail(500, 'server_error', 'Could not save.');
  await admin().from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: 'profile.update', entity: 'profile', entity_id: g.s.userId });
  return ok({ fullName: body.data.fullName, phone });
}
