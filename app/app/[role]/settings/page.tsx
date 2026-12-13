import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { getSettings } from '@/lib/settings';
import { SettingsForm, BroadcastForm } from '@/components/settings-forms';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';

type SettingCard = { title: string; description: string; href: string; icon: string; access?: string };

export default async function Settings() {
  const session = await requireRole(['customer', 'staff', 'receptionist', 'manager', 'admin']);
  const role = session.role;
  const adminUser = role === 'admin';
  const settings = adminUser ? await getSettings(session.salonId) : null;

  const cards: SettingCard[] = [
    { title: 'Appearance & accessibility', description: 'Personal theme, compact density, text size, contrast and motion.', href: `/app/${role}/profile#accessibility`, icon: '◐' },
    { title: 'Profile & account security', description: 'Contact details, password, notification preferences and recovery.', href: `/app/${role}/profile`, icon: '◎' },
    { title: 'Salon profile & branches', description: 'Verified public details, branch locations, hours and service coverage.', href: adminUser ? '/app/admin/branches' : `/app/${role}/team`, icon: '⌂', access: adminUser ? 'Business configuration' : 'Role-scoped view' },
    { title: 'Booking policies', description: 'Booking notice, cancellations, rescheduling, no-shows, deposits and waitlists.', href: `/app/${role}/policies`, icon: '▣' },
    { title: 'Payments & cash control', description: 'Collections, receipts, cash drawers, refunds and reconciliation.', href: `/app/${role}/cash`, icon: 'K', access: role === 'receptionist' ? 'Collect and manage' : 'Permission-controlled' },
    { title: 'Notifications & messaging', description: 'Email, SMS, WhatsApp, reminders, templates and delivery history.', href: `/app/${role}/notifications`, icon: '♧' },
    { title: 'Legal & compliance', description: 'Terms, privacy, marketing consent, data retention and incident handling.', href: `/app/${role}/policies`, icon: '§' },
    { title: 'Users, roles & security', description: 'Role assignment, branch scope, MFA, sessions and audit controls.', href: adminUser ? '/app/admin/users' : `/app/${role}/profile`, icon: '♙', access: adminUser ? 'Admin / owner authority' : 'Personal account only' },
    { title: 'Team & workforce', description: 'Working hours, attendance, breaks, overtime, time off and commission rules.', href: role === 'customer' ? `/app/${role}/profile` : `/app/${role}/workforce`, icon: '♧' },
    { title: 'Customer experience', description: 'Loyalty, reviews, feedback, family profiles and customer preferences.', href: role === 'customer' ? '/app/customer/rewards' : `/app/${role}/customers`, icon: '♡' },
    { title: 'Integrations & data', description: 'M-Pesa, messaging providers, calendars, exports, backups and API governance.', href: adminUser ? '#integrations' : `/app/${role}/profile`, icon: '⇄', access: adminUser ? 'Privileged configuration' : 'Not available for this role' }
  ];

  const visible = cards.filter(card => {
    if (card.title === 'Payments & cash control') return ['receptionist', 'manager', 'admin'].includes(role);
    if (card.title === 'Salon profile & branches') return ['manager', 'admin'].includes(role);
    if (card.title === 'Team & workforce') return role !== 'customer';
    if (card.title === 'Integrations & data') return adminUser;
    return true;
  });

  return (
    <>
      <PageHeader title="Settings & preferences" description="One organised home for your personal experience and the settings your role is allowed to manage." />
      <div className="mb-5 rounded-2xl border border-line bg-champagne/30 p-4">
        <p className="eyebrow">Personal, not global</p>
        <p className="mt-1 text-sm text-muted">Your theme, text size and workspace density are saved to your account. Changing them will never change another person’s screen.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map(card => (
          <Link key={card.title} href={card.href} className="group card card-hover flex min-h-28 gap-3 p-4 hover:border-brand/40">
            <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-champagne text-lg text-brand">{card.icon}</span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{card.title}</span>
              <span className="mt-1 block text-xs leading-5 text-muted">{card.description}</span>
              {card.access && <span className="mt-2 block text-[10px] font-medium text-brand">{card.access}</span>}
            </span>
          </Link>
        ))}
      </div>

      {adminUser && settings && <>
        <div className="mt-7 flex items-center justify-between gap-3">
          <div><h2 className="text-base font-semibold">Business configuration</h2><p className="mt-1 text-xs text-muted">These controls are visible only to authorised administrators. Payment policy changes remain subject to owner approval where configured.</p></div>
          <span className="badge bg-champagne text-brand">{session.authority === 'owner' ? 'Owner authority' : 'Admin'}</span>
        </div>
        <details className="card mt-3">
          <summary className="cursor-pointer text-sm font-semibold">Salon profile and booking rules</summary>
          <div className="mt-4"><SettingsForm s={settings} authority={session.authority === 'owner' ? 'owner' : 'admin'} /></div>
        </details>
        <details className="card mt-3">
          <summary className="cursor-pointer text-sm font-semibold">Notifications and customer announcements</summary>
          <div className="mt-4"><BroadcastForm /></div>
        </details>
        <details className="card mt-3" id="integrations">
          <summary className="cursor-pointer text-sm font-semibold">Integrations, data and recovery</summary>
          <div className="mt-3 space-y-3 text-sm">
            <div className="rounded-xl border border-line p-3"><p className="font-medium">M-Pesa / Daraja</p><p className="mt-1 text-xs text-muted">Keep credentials server-side. Require verified callbacks, amount and reference matching, idempotency, and an HTTPS callback endpoint before enabling live collections.</p></div>
            <div className="rounded-xl border border-line p-3"><p className="font-medium">Email, SMS and WhatsApp</p><p className="mt-1 text-xs text-muted">Use approved providers, customer consent, delivery logs, retry controls and suppression handling. Do not send promotional messages without opt-in.</p></div>
            <div className="rounded-xl border border-line p-3"><p className="font-medium">Calendar, exports and backups</p><p className="mt-1 text-xs text-muted">Use per-user calendar consent, permission-gated exports, scheduled backups and documented restore testing. Keep API secrets out of browser forms.</p></div>
          </div>
        </details>
      </>}
      <div className="mt-6 rounded-xl border border-line bg-card p-4">
        <p className="text-sm font-semibold">Need to update a policy?</p>
        <p className="mt-1 text-xs text-muted">Customers and staff can read published salon policies. Only authorised policy managers can create or publish new versions.</p>
        <Link href={`/app/${role}/policies`} className="link mt-2 inline-flex text-sm">Open legal and policy centre →</Link>
      </div>
    </>
  );
}
