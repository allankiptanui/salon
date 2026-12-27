import { admin } from '@/lib/supabase/admin';
import { getSession } from '@/lib/session';

export type InventoryMembershipRole = 'owner' | 'admin' | 'manager' | 'receptionist' | 'staff';

export type InventoryTenantContext = {
  salonId: string;
  membershipRole: InventoryMembershipRole;
  branchIds: string[];
};

const MEMBERSHIP_ROLES: InventoryMembershipRole[] = ['owner', 'admin', 'manager', 'receptionist', 'staff'];

/**
 * Resolve tenant and branch scope from the verified application session and
 * server-side membership records. This is context only, not an authorization
 * decision: callers must still enforce the approved inventory permission key.
 */
export async function getInventoryTenantContexts(): Promise<InventoryTenantContext[]> {
  const session = await getSession();
  if (!session) return [];

  const db = admin();
  const { data: memberships, error: membershipError } = await db
    .from('salon_memberships')
    .select('salon_id,role')
    .eq('user_id', session.userId)
    .eq('active', true);

  if (membershipError) throw new Error('inventory_context_unavailable');

  const contexts: InventoryTenantContext[] = [];
  for (const membership of memberships ?? []) {
    if (!MEMBERSHIP_ROLES.includes(membership.role as InventoryMembershipRole)) continue;

    let branchIds: string[] = [];
    if (membership.role === 'owner' || membership.role === 'admin') {
      const { data: branches, error } = await db
        .from('salon_branches')
        .select('id')
        .eq('salon_id', membership.salon_id)
        .eq('active', true);
      if (error) throw new Error('inventory_context_unavailable');
      branchIds = (branches ?? []).map((branch: { id: string }) => branch.id);
    } else {
      const { data: assignments, error } = await db
        .from('salon_branch_assignments')
        .select('branch_id')
        .eq('salon_id', membership.salon_id)
        .eq('user_id', session.userId)
        .eq('active', true);
      if (error) throw new Error('inventory_context_unavailable');
      branchIds = [...new Set((assignments ?? []).map((assignment: { branch_id: string }) => assignment.branch_id))];
    }

    contexts.push({
      salonId: membership.salon_id,
      membershipRole: membership.role as InventoryMembershipRole,
      branchIds
    });
  }

  return contexts;
}
