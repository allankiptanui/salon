import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { type Role, isRole, homeFor } from '@/lib/permissions';

export type Session = { userId: string; email: string | null; fullName: string | null; role: Role };

// Verified identity (signature-checked claims) + role from the database. Null if logged out/suspended.
export async function getSession(): Promise<Session | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) return null;
  const { data: p } = await admin().from('profiles')
    .select('role,email,full_name,suspended_at,deleted_at').eq('id', userId).maybeSingle();
  if (!p || p.suspended_at || p.deleted_at || !isRole(p.role)) return null;
  return { userId, email: p.email, fullName: p.full_name, role: p.role };
}

// For pages: redirect to login, or to the user's own home if the role doesn't match.
export async function requireRole(allowed: Role[]): Promise<Session> {
  const s = await getSession();
  if (!s) redirect('/login');
  if (!allowed.includes(s.role)) redirect(homeFor(s.role));
  return s;
}
