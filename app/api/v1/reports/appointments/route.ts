import { admin } from '@/lib/supabase/admin';
import { fail, guard } from '@/lib/api';
import { rangeQuery } from '@/lib/salon-schemas';
import { dayRange } from '@/lib/salon/staff';
import { toCsv } from '@/lib/salon/csv';

const MAX_ROWS = 10000;

// GET ?from=YYYY-MM-DD&to=YYYY-MM-DD  ->  appointments.csv (Nairobi dates, max 366 days, 10,000 rows)
export async function GET(req: Request) {
  const g = await guard('reports:view', { limit: 10 });
  if ('res' in g) return g.res;
  const q = rangeQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return fail(400, 'invalid', 'Choose a from and to date (max 366 days).');

  const branchParam = new URL(req.url).searchParams.get('branch') ?? '';
  if (branchParam && !g.s.branchIds.includes(branchParam)) return fail(403, 'branch_forbidden', 'You cannot export data for that branch.');
  const branchFilter = branchParam ? [branchParam] : g.s.branchIds;

  const { data, error } = await admin().from('appointments')
    .select('id,starts_at,status,price,payment_status,created_at,salon_services!appointments_service_id_fkey(name),customer:profiles!customer_id(full_name,phone),staff_profiles!appointments_staff_id_fkey(profiles(full_name))')
    .eq('salon_id', g.s.salonId).in('branch_id', branchFilter).gte('starts_at', dayRange(q.data.from)[0]).lt('starts_at', dayRange(q.data.to)[1])
    .order('starts_at').limit(MAX_ROWS);
  if (error) return fail(500, 'server_error', 'Could not build the report.');

  const local = (iso: string) => new Date(iso).toLocaleString('sv-SE', { timeZone: 'Africa/Nairobi' });
  const csv = toCsv(
    ['id', 'starts_at_nairobi', 'service', 'stylist', 'customer', 'phone', 'status', 'price_kes', 'payment_status', 'booked_at_nairobi'],
    (data ?? []).map((a: any) => [a.id, local(a.starts_at), a.salon_services?.name, a.staff_profiles?.profiles?.full_name,
      a.customer?.full_name, a.customer?.phone ? `+${a.customer.phone}` : '', a.status, a.price, a.payment_status, local(a.created_at)])
  );
  await admin().from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: 'report.export', entity: 'appointments', meta: { ...q.data, branch: branchParam || 'all_authorized', rows: data?.length ?? 0 } });
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="appointments-${q.data.from}_${q.data.to}.csv"`,
      'Cache-Control': 'no-store'
    }
  });
}
