import { admin } from '@/lib/supabase/admin';
import { fail, guard } from '@/lib/api';
import { toCsv } from '@/lib/salon/csv';

export async function GET() {
  const g = await guard('user:manage', { limit: 5 });
  if ('res' in g) return g.res;
  const db = admin();
  const [{ data: memberships, error: memberError }, { data: customers, error: customerError }] = await Promise.all([
    db.from('salon_memberships').select('user_id,role,active').eq('salon_id', g.s.salonId),
    db.from('salon_customers').select('customer_id,active').eq('salon_id', g.s.salonId)
  ]);
  if (memberError || customerError) return fail(500, 'server_error', 'Could not export.');
  const ids = [...new Set([
    ...(memberships ?? []).map((m: any) => m.user_id),
    ...(customers ?? []).map((c: any) => c.customer_id)
  ])];
  const { data, error } = ids.length
    ? await db.from('profiles').select('id,email,full_name,phone,role,suspended_at,created_at')
        .in('id', ids).is('deleted_at', null).order('created_at').limit(10000)
    : { data: [], error: null };
  if (error) return fail(500, 'server_error', 'Could not export.');
  const memberById = new Map((memberships ?? []).map((m: any) => [m.user_id, m]));
  const customerById = new Map((customers ?? []).map((c: any) => [c.customer_id, c]));
  const csv = toCsv(['id', 'email', 'name', 'phone', 'salon_role', 'active', 'joined'],
    (data ?? []).map((u: any) => {
      const member: any = memberById.get(u.id);
      const customer: any = customerById.get(u.id);
      const role = member ? (member.role === 'owner' ? 'admin' : member.role) : 'customer';
      const active = member ? member.active : customer?.active;
      return [u.id, u.email, u.full_name, u.phone ? `+${u.phone}` : '', role, active ? 'yes' : 'no', u.created_at];
    }));
  await db.from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: 'export.users', entity: 'salon_members', meta: { rows: data?.length ?? 0 } });
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="users.csv"', 'Cache-Control': 'no-store' } });
}
