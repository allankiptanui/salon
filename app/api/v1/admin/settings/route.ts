import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';
import { settingsBody } from '@/lib/salon-schemas';

export async function PUT(req: Request) {
  const g = await guard('user:manage', { limit: 20 });
  if ('res' in g) return g.res;
  const b = settingsBody.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid_setting', 'One of the settings is out of range.');
  const values = Object.fromEntries(Object.entries(b.data).map(([k, v]) => [k, String(v)]));
  const { error } = await admin().rpc('save_salon_settings', { p_actor: g.s.userId, p_salon: g.s.salonId, p_values: values });
  if (error) return dbFail(error);
  return ok({ saved: true });
}
