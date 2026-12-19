import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { getSettings } from '@/lib/settings';
import { SettingsForm, BroadcastForm } from '@/components/settings-forms';
import { fmtDateTime } from '@/lib/salon/dates';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';

export default async function Settings() {
  const session = await requireRole(['admin']);
  const db = admin();
  const s = await getSettings(session.salonId);
  const memberCount = async (roles: string[], active?: boolean) => {
    let q = db.from('salon_memberships').select('id', { count: 'exact', head: true })
      .eq('salon_id', session.salonId).in('role', roles);
    if (active !== undefined) q = q.eq('active', active);
    return (await q).count ?? 0;
  };
  const customerCount = async (active?: boolean) => {
    let q = db.from('salon_customers').select('customer_id', { count: 'exact', head: true }).eq('salon_id', session.salonId);
    if (active !== undefined) q = q.eq('active', active);
    return (await q).count ?? 0;
  };
  const [customers, staff, managers, admins, inactiveMembers, inactiveCustomers, { data: changes }] = await Promise.all([
    customerCount(true), memberCount(['staff'], true), memberCount(['manager'], true),
    memberCount(['owner','admin'], true), memberCount(['owner','admin','manager','staff'], false),
    customerCount(false),
    db.from('audit_logs').select('id,created_at,actor_id,action,entity_id,meta').eq('salon_id', session.salonId)
      .in('action', ['membership.role', 'membership.suspend', 'membership.restore', 'customer.suspend', 'customer.restore'])
      .order('created_at', { ascending: false }).limit(5)
  ]);
  const suspended = inactiveMembers + inactiveCustomers;
  const ids = [...new Set((changes ?? []).flatMap((c: any) => [c.actor_id, c.entity_id]).filter(Boolean))];
  const { data: people } = ids.length ? await db.from('profiles').select('id,full_name,email').in('id', ids) : { data: [] as any[] };
  const who = new Map((people ?? []).map((p: any) => [p.id, p.full_name || p.email]));

  const tiles: [string, number][] = [['Customers', customers], ['Stylists', staff], ['Managers', managers], ['Admins', admins], ['Suspended', suspended]];
  return (
    <>
      <PageHeader title="Settings" />

      <h2 className="label mt-8">Configuration centre</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Link href="/app/admin/branches" className="card hover:border-brand/40"><p className="font-semibold">Branches and locations</p><p className="mt-1 text-xs text-muted">Branch hours, managers and service coverage</p></Link>
        <Link href="/provider/billing" className="card hover:border-brand/40"><p className="font-semibold">Subscription and billing</p><p className="mt-1 text-xs text-muted">Provider plan, subscription status, invoices and recorded payments</p></Link>
        <Link href="/app/admin/policies" className="card hover:border-brand/40"><p className="font-semibold">Policy centre</p><p className="mt-1 text-xs text-muted">Versioned booking, privacy, refunds, overtime and customer policies</p></Link>
        <Link href="/app/admin/waiver-policy" className="card hover:border-brand/40"><p className="font-semibold">Deposit waiver rules</p><p className="mt-1 text-xs text-muted">Eligibility thresholds and manager waiver controls</p></Link>
        <Link href="/app/admin/loyalty-settings" className="card hover:border-brand/40"><p className="font-semibold">Loyalty and referrals</p><p className="mt-1 text-xs text-muted">Configure points and referral reward values</p></Link>
        <Link href="/app/admin/commissions" className="card hover:border-brand/40"><p className="font-semibold">Commission rules</p><p className="mt-1 text-xs text-muted">Effective-dated service and branch commission configuration</p></Link>
        <Link href="/app/admin/customer-feed" className="card hover:border-brand/40"><p className="font-semibold">Customer engagement</p><p className="mt-1 text-xs text-muted">Care tips, announcements, aftercare and offers</p></Link>
        <Link href="/app/admin/workforce" className="card hover:border-brand/40"><p className="font-semibold">Workforce operations</p><p className="mt-1 text-xs text-muted">Attendance, breaks, overtime, tips and payouts</p></Link>
        <Link href="/app/admin/reviews" className="card hover:border-brand/40"><p className="font-semibold">Reviews and quality</p><p className="mt-1 text-xs text-muted">Verified customer feedback and moderation</p></Link>
        <Link href="/app/admin/reports" className="card hover:border-brand/40"><p className="font-semibold">Management reports</p><p className="mt-1 text-xs text-muted">Branch, service, stylist, payments and cancellation analysis</p></Link>
        <Link href="/app/admin/followups" className="card hover:border-brand/40"><p className="font-semibold">Appointment recovery</p><p className="mt-1 text-xs text-muted">Customer cancellations, stylist declines and escalations</p></Link>
      </div>

      <h2 className="label mt-8">Salon and booking rules</h2>
      <SettingsForm s={s} authority={session.authority === 'owner' ? 'owner' : 'admin'} />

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
              <span>{who.get(c.actor_id) ?? 'someone'} · {c.action === 'membership.role' ? `set ${who.get(c.entity_id) ?? 'a user'} to ${c.meta?.to}` : `${c.action.endsWith('suspend') ? 'suspended' : 'restored'} ${who.get(c.entity_id) ?? 'a user'}`}</span>
              <span className="text-muted">{fmtDateTime(c.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
