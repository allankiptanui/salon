import { admin } from '@/lib/supabase/admin';
import { fail, guard } from '@/lib/api';
import { toCsv } from '@/lib/salon/csv';

export async function GET() {
  const g = await guard('user:manage', { limit: 5 });
  if ('res' in g) return g.res;
  const { data, error } = await admin().from('profiles')
    .select('id,email,full_name,phone,role,suspended_at,created_at').is('deleted_at', null).order('created_at').limit(10000);
  if (error) return fail(500, 'server_error', 'Could not export.');
  const csv = toCsv(['id', 'email', 'name', 'phone', 'role', 'suspended', 'joined'],
    (data ?? []).map((u: any) => [u.id, u.email, u.full_name, u.phone ? `+${u.phone}` : '', u.role, u.suspended_at ? 'yes' : 'no', u.created_at]));
  await admin().from('audit_logs').insert({ actor_id: g.s.userId, action: 'export.users', entity: 'profiles', meta: { rows: data?.length ?? 0 } });
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="users.csv"', 'Cache-Control': 'no-store' } });
}
