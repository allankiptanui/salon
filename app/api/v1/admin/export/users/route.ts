import { admin } from '@/lib/supabase/admin';
import { fail, guard } from '@/lib/api';
import { toCsv } from '@/lib/salon/csv';

export async function GET() {
  const g = await guard('user:manage', { limit: 5 });
  if ('res' in g) return g.res;
  const db = admin();

  // A salon administrator may export only people associated with this salon.
  // Never enumerate the global profiles table through the service-role client.
  const [{ data: memberships, error: membershipError }, { data: customers, error: customerError }] = await Promise.all([
    db.from('salon_memberships').select('user_id').eq('salon_id', g.s.salonId),
    db.from('salon_customers').select('customer_id').eq('salon_id', g.s.salonId)
  ]);
  if (membershipError || customerError) {
    return fail(500, 'server_error', 'Could not determine the salon user list.');
  }

  const userIds = [...new Set([
    ...(memberships ?? []).map((row: any) => row.user_id),
    ...(customers ?? []).map((row: any) => row.customer_id)
  ].filter((id): id is string => typeof id === 'string'))];
  if (userIds.length > 10000) {
    return fail(413, 'export_too_large', 'This salon has more than 10,000 associated accounts. Narrow the export before retrying.');
  }

  const { data, error } = userIds.length
    ? await db.from('profiles')
        .select('id,email,full_name,phone,role,suspended_at,created_at')
        .in('id', userIds).is('deleted_at', null).order('created_at').limit(10000)
    : { data: [], error: null };
  if (error) return fail(500, 'server_error', 'Could not export.');

  const csv = toCsv(['id', 'email', 'name', 'phone', 'role', 'suspended', 'joined'],
    (data ?? []).map((u: any) => [u.id, u.email, u.full_name, u.phone ? `+${u.phone}` : '', u.role, u.suspended_at ? 'yes' : 'no', u.created_at]));
  await db.from('audit_logs').insert({
    actor_id: g.s.userId, salon_id: g.s.salonId,
    action: 'export.users', entity: 'profiles', meta: { rows: data?.length ?? 0 }
  });
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="users.csv"', 'Cache-Control': 'no-store' } });
}
