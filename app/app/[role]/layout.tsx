import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { isRole, type Role } from '@/lib/permissions';
import { admin } from '@/lib/supabase/admin';
import { NAV } from '@/lib/nav';
import { Shell } from '@/components/shell/shell';

export const dynamic = 'force-dynamic';

export default async function AreaLayout({ children, params }: { children: React.ReactNode; params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (!isRole(role)) notFound();
  const allowed: Role[] = role === 'admin' ? ['admin'] : role === 'manager' ? ['manager', 'admin'] : [role];
  const s = await requireRole(allowed);

  const { count } = await admin().from('notifications')
    .select('id', { count: 'exact', head: true }).eq('user_id', s.userId).eq('salon_id', s.salonId).is('read_at', null);

  return <Shell role={role} userId={s.userId} items={NAV[role]} unread={count ?? 0} name={s.fullName ?? ''} email={s.email ?? ''}>{children}</Shell>;
}
