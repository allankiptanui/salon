import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { getSettings } from '@/lib/settings';
import { SettingsForm, BroadcastForm } from '@/components/settings-forms';
import { fmtDateTime } from '@/lib/salon/dates';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';

export default async function Settings() {
  await requireRole(['admin']);
  const db = admin();
  const s = await getSettings();
  const count = async (role?: string, suspended?: boolean) => {
    let q = db.from('profiles').select('id', { count: 'exact', head: true }).is('deleted_at', null);
    if (role) q = q.eq('role', role);
    if (suspended) q = q.not('suspended_at', 'is', null);
    return (await q).count ?? 0;
  };
  const [customers, staff, managers, admins, suspended, { data: changes }] = await Promise.all([
    count('customer'), count('staff'), count('manager'), count('admin'), count(undefined, true),
    db.from('audit_logs').select('id,created_at,actor_id,action,entity_id,meta').in('action', ['user.role', 'user.suspend', 'user.restore']).order('created_at', { ascending: false }).limit(5)
  ]);
  const ids = [...new Set((changes ?? []).flatMap((c: any) => [c.actor_id, c.entity_id]).filter(Boolean))];
  const { data: people } = ids.length ? await db.from('profiles').select('id,full_name,email').in('id', ids) : { data: [] as any[] };
  const who = new Map((people ?? []).map((p: any) => [p.id, p.full_name || p.email]));

  const tiles: [string, number][] = [['Customers', customers], ['Stylists', staff], ['Managers', managers], ['Admins', admins], ['Suspended', suspended]];
  return (
    <>
      <PageHeader title="Settings" />

      <h2 className="label mt-8">Salon and booking rules</h2>
      <SettingsForm s={s} />

      <h2 className="label mt-10">Notify people</h2>
      <BroadcastForm />

      <h2 className="label mt-10">Security overview</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {tiles.map(([label, n]) => <div key={label} className="card"><p className="label !mb-1">{label}</p><p className="text-xl font-semibold">{n}</p></div>)}
      </div>
      <h3 className="label mt-6">Latest account changes</h3>
      {!changes?.length ? <p className="text-sm text-muted">None yet.</p> : (
        <ul className="space-y-1 text-sm">
          {changes.map((c: any) => (
            <li key={c.id} className="flex flex-wrap justify-between gap-2 border-b border-fg/10 py-2">
              <span>{who.get(c.actor_id) ?? 'someone'} · {c.action === 'user.role' ? `set ${who.get(c.entity_id) ?? 'a user'} to ${c.meta?.to}` : `${c.action === 'user.suspend' ? 'suspended' : 'restored'} ${who.get(c.entity_id) ?? 'a user'}`}</span>
              <span className="text-muted">{fmtDateTime(c.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
