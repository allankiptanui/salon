import { admin } from '@/lib/supabase/admin';
import { ok, fail, authed } from '@/lib/api';
import { readBody } from '@/lib/salon-schemas';

// Mark my notifications read: { all: true } or { ids: [...] }. Only ever touches my own rows.
export async function POST(req: Request) {
  const g = await authed();
  if ('res' in g) return g.res;
  const body = readBody.safeParse(await req.json().catch(() => null));
  if (!body.success || (!body.data.all && !body.data.ids?.length)) return fail(400, 'invalid', 'Nothing to mark.');
  let q = admin().from('notifications').update({ read_at: new Date().toISOString() })
    .eq('user_id', g.s.userId).eq('salon_id', g.s.salonId).is('read_at', null);
  if (!body.data.all) q = q.in('id', body.data.ids!);
  const { error } = await q;
  if (error) return fail(500, 'server_error', 'Could not update.');
  return ok({ done: true });
}
