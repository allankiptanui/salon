import { admin } from '@/lib/supabase/admin';
import { fail, authed } from '@/lib/api';
import { pageQuery } from '@/lib/salon-schemas';

export async function GET(req: Request) {
  const g = await authed();
  if ('res' in g) return g.res;
  const q = pageQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  const from = (q.page - 1) * q.pageSize;
  const { data, count, error } = await admin().from('notifications')
    .select('id,title,body,read_at,created_at', { count: 'exact' })
    .eq('user_id', g.s.userId).eq('salon_id', g.s.salonId).order('created_at', { ascending: false }).range(from, from + q.pageSize - 1);
  if (error) return fail(500, 'server_error', 'Could not load notifications.');
  return Response.json({ data, page: q.page, pageSize: q.pageSize, total: count ?? 0 });
}
