// Single source of truth for who may do what. Server code calls can() / requirePermission().
export const ROLES = ['customer', 'staff', 'receptionist', 'manager', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export type Permission =
  | 'appointment:book' | 'appointment:read_own' | 'appointment:cancel_own'
  | 'appointment:read_assigned' | 'appointment:update_assigned'
  | 'appointment:read_all' | 'appointment:update_any'
  | 'service:manage' | 'staff:manage' | 'customer:read_all'
  | 'media:manage' | 'reports:view' | 'user:manage' | 'audit:view' | 'branch:assign' | 'request:manage' | 'policy:manage' | 'approval:manage' | 'request:submit'
  | 'cash:collect' | 'cash:manage' | 'cash:reconcile' | 'cash:refund'
  | 'inventory:view' | 'inventory:view_cost' | 'inventory:view_ledger'
  | 'inventory:manage' | 'inventory:adjust' | 'inventory:transfer';

const customer: Permission[] = ['appointment:book', 'appointment:read_own', 'appointment:cancel_own'];
// Stylists see backbar availability only (no costs); the API narrows the product types they can read.
const staff: Permission[] = ['appointment:read_assigned', 'appointment:update_assigned', 'inventory:view'];
// Reception manages the active till and collects payments, but cannot reconcile a
// branch day or approve/execute refunds. Those remain management/owner controls.
// Reception also sees retail availability for selling, but never costs, the ledger, or stock controls.
const receptionist: Permission[] = ['cash:collect', 'cash:manage', 'inventory:view'];
const manager: Permission[] = [
  ...staff, 'appointment:read_all', 'appointment:update_any', 'service:manage',
  'staff:manage', 'media:manage', 'customer:read_all', 'reports:view', 'request:submit',
  'cash:collect', 'cash:manage', 'cash:reconcile', 'cash:refund',
  'inventory:view', 'inventory:view_cost', 'inventory:view_ledger', 'inventory:manage', 'inventory:adjust', 'inventory:transfer'
];
const admin: Permission[] = [...manager, 'user:manage', 'audit:view', 'branch:assign', 'request:manage', 'policy:manage', 'approval:manage', 'request:submit'];

export const PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  customer: new Set(customer),
  staff: new Set(staff),
  receptionist: new Set(receptionist),
  manager: new Set(manager),
  admin: new Set(admin)
};

export function isRole(v: unknown): v is Role {
  return typeof v === 'string' && (ROLES as readonly string[]).includes(v);
}
export function can(role: unknown, perm: Permission): boolean {
  return isRole(role) && PERMISSIONS[role].has(perm);
}

/** A shared read-all permission never grants salon-wide access by itself. */
export function appointmentReadBranchScope(role: unknown, branchIds: string[]): string[] | null {
  return can(role, 'appointment:read_all') ? branchIds : null;
}

export function homeFor(role: Role): string {
  return `/app/${role}`;
}
