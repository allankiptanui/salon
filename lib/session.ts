import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { type Role, homeFor } from '@/lib/permissions';

export type SalonAuthority = 'owner' | 'admin' | 'manager' | 'receptionist' | 'staff' | 'customer';
export type Session = {
  userId: string;
  email: string | null;
  fullName: string | null;
  role: Role;
  authority: SalonAuthority;
  salonId: string;
  branchId: string;
  branchIds: string[];
};

const membershipRole = (role: string): Role | null => {
  if (role === 'owner' || role === 'admin') return 'admin';
  if (role === 'manager' || role === 'staff' || role === 'receptionist') return role;
  return null;
};

// Auth identity comes from verified Supabase claims. Operational authorization
// comes from an active salon membership, never from a browser-supplied role.
export async function getSession(): Promise<Session | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) return null;

  const db = admin();
  const { data: profile } = await db.from('profiles')
    .select('email,full_name,role,suspended_at,deleted_at')
    .eq('id', userId).maybeSingle();
  if (!profile || profile.suspended_at || profile.deleted_at) return null;

  const cookieStore = await cookies();
  const requestedSalonId = cookieStore.get('lilland_salon_id')?.value;
  let salonId: string | null = null;
  let role: Role | null = null;
  let authority: SalonAuthority | null = null;

  const membershipsQuery = db.from('salon_memberships')
    .select('salon_id,role,salons!inner(active)')
    .eq('user_id', userId).eq('active', true);
  const { data: memberships, error: membershipError } = requestedSalonId
    ? await membershipsQuery.eq('salon_id', requestedSalonId)
    : await membershipsQuery.order('created_at', { ascending: true }).limit(1);
  if (membershipError) {
    console.error('[session] membership lookup failed:', membershipError.message);
    return null;
  }
  const membership = memberships?.[0] as { salon_id: string; role: string; salons?: { active?: boolean } } | undefined;
  if (membership && membership.salons?.active !== false) {
    salonId = membership.salon_id;
    role = membershipRole(membership.role);
    authority = membership.role as SalonAuthority;
  }

  // Customers are associated with salons separately from staff/management roles.
  if (!salonId) {
    let customersQuery = db.from('salon_customers').select('salon_id,salons!inner(active)')
      .eq('customer_id', userId).eq('active', true);
    if (requestedSalonId) customersQuery = customersQuery.eq('salon_id', requestedSalonId);
    const { data: customers, error } = await customersQuery.order('created_at', { ascending: true }).limit(1);
    if (error) {
      console.error('[session] customer salon lookup failed:', error.message);
      return null;
    }
    const customerSalon = customers?.[0] as { salon_id: string; salons?: { active?: boolean } } | undefined;
    if (customerSalon && customerSalon.salons?.active !== false) {
      salonId = customerSalon.salon_id;
      role = 'customer';
      authority = 'customer';
    }
  }
  if (!salonId || !role || !authority) return null;

  let branchIds: string[] = [];
  if (role === 'staff') {
    const { data: staff } = await db.from('staff_profiles')
      .select('branch_id').eq('salon_id', salonId).eq('user_id', userId).maybeSingle();
    if (staff?.branch_id) branchIds = [staff.branch_id];
  } else if (role === 'manager' || role === 'receptionist') {
    const { data: assignments, error } = await db.from('salon_branch_assignments')
      .select('branch_id').eq('salon_id', salonId).eq('user_id', userId).eq('active', true);
    if (error) {
      console.error('[session] branch assignment lookup failed:', error.message);
      return null;
    }
    branchIds = [...new Set((assignments ?? []).map((a) => a.branch_id))];
  } else if (role === 'admin') {
    const { data: branches, error } = await db.from('salon_branches')
      .select('id').eq('salon_id', salonId).eq('active', true);
    if (error) {
      console.error('[session] admin branch lookup failed:', error.message);
      return null;
    }
    branchIds = (branches ?? []).map((b) => b.id);
  } else {
    const { data: branch } = await db.from('salon_branches')
      .select('id').eq('salon_id', salonId).eq('active', true).eq('is_primary', true).maybeSingle();
    if (branch?.id) branchIds = [branch.id];
  }

  const branchId = branchIds[0] ?? null;
  if (!branchId) return null;

  return {
    userId,
    email: profile.email,
    fullName: profile.full_name,
    role,
    authority,
    salonId,
    branchId,
    branchIds
  };
}

export async function requireRole(allowed: Role[]): Promise<Session> {
  const session = await getSession();
  if (!session) redirect('/login');
  if (!allowed.includes(session.role)) redirect(homeFor(session.role));
  return session;
}
