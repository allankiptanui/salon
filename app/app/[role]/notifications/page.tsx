import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { MarkAllRead } from '@/components/mark-read';
import { fmtDateTime } from '@/lib/salon/dates';
import { PageHeader } from '@/components/ui/page-header';
import { NotificationPreferences } from '@/components/notification-preferences';

export const dynamic = 'force-dynamic';
const PAGE = 20;

export default async function Notifications({ searchParams, params }: { searchParams: Promise<{ page?: string }>; params: Promise<{ role: string }> }) {
  const { role } = await params;
  const s = await requireRole(['customer', 'staff', 'receptionist', 'manager', 'admin']);
  const page = Math.max(1, Math.min(1000, Number((await searchParams).page) || 1));
  const { data, count } = await admin().from('notifications')
    .select('id,title,body,read_at,created_at', { count: 'exact' })
    .eq('user_id', s.userId).eq('salon_id', s.salonId).order('created_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const hasUnread = (data ?? []).some((n: any) => !n.read_at);

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <PageHeader title="Notifications" />
        {hasUnread && <MarkAllRead />}
      </div>
      <NotificationPreferences />
      {!data?.length ? <p className="card mt-6 text-sm text-muted">You're all caught up.</p> : (
        <ul className="mt-6 space-y-2">
          {data.map((n: any) => (
            <li key={n.id} className={`card ${n.read_at ? 'opacity-70' : 'border-brand/40'}`}>
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium">{!n.read_at && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-brand" aria-label="unread" />}{n.title}</p>
                <span className="whitespace-nowrap text-xs text-muted">{fmtDateTime(n.created_at)}</span>
              </div>
              {n.body && <p className="mt-1 text-sm text-muted">{n.body}</p>}
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="mt-6 flex items-center justify-between text-sm">
          {page > 1 ? <Link className="btn-ghost" href={`/app/${role}/notifications?page=${page - 1}`}>Previous</Link> : <span />}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages ? <Link className="btn-ghost" href={`/app/${role}/notifications?page=${page + 1}`}>Next</Link> : <span />}
        </div>
      )}
    </>
  );
}
