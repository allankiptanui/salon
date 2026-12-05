import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';
import { broadcastBody } from '@/lib/salon-schemas';

export async function POST(req: Request) {
  const g = await guard('user:manage', { limit: 5 });
  if ('res' in g) return g.res;
  const b = broadcastBody.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid_message', 'Title is required (max 80 characters), message max 500.');
  const { data, error } = await admin().rpc('broadcast_notification_for_salon', {
    p_actor: g.s.userId, p_salon: g.s.salonId, p_audience: b.data.audience, p_title: b.data.title, p_body: b.data.body
  });
  if (error) return dbFail(error);
  return ok({ recipients: data });
}
