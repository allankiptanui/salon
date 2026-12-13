import { admin } from '@/lib/supabase/admin';
import { fail, guard } from '@/lib/api';
import { rangeQuery } from '@/lib/salon-schemas';
import { dayRange } from '@/lib/salon/staff';
import { toCsv } from '@/lib/salon/csv';

export async function GET(req: Request) {
  const g = await guard('audit:view', { limit: 5 });
  if ('res' in g) return g.res;
  const q = rangeQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return fail(400, 'invalid', 'Choose a from and to date (max 366 days).');
  const db = admin();
  const { data, error } = await db.from('audit_logs').select('created_at,actor_id,action,entity,entity_id,meta')
    .eq('salon_id', g.s.salonId).gte('created_at', dayRange(q.data.from)[0]).lt('created_at', dayRange(q.data.to)[1]).order('created_at').limit(10000);
  if (error) return fail(500, 'server_error', 'Could not export.');
  const ids = [...new Set((data ?? []).map((r: any) => r.actor_id).filter(Boolean))];
  const { data: people } = ids.length ? await db.from('profiles').select('id,email').in('id', ids) : { data: [] as any[] };
  const email = new Map((people ?? []).map((p: any) => [p.id, p.email]));
  const csv = toCsv(['time_nairobi', 'actor', 'action', 'entity', 'entity_id', 'details'],
    (data ?? []).map((r: any) => [new Date(r.created_at).toLocaleString('sv-SE', { timeZone: 'Africa/Nairobi' }), email.get(r.actor_id) ?? r.actor_id ?? 'system', r.action, r.entity, r.entity_id, JSON.stringify(r.meta ?? {})]));
  await db.from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: 'export.audit', entity: 'audit_logs', meta: { ...q.data, rows: data?.length ?? 0 } });
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="audit-${q.data.from}_${q.data.to}.csv"`, 'Cache-Control': 'no-store' } });
}
