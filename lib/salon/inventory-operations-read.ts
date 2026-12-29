import 'server-only';

import { admin } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type { Session } from '@/lib/session';

export type InventoryOperationsReadModel = {
  canReceiveDelivery: boolean;
  canRequestAdjustment: boolean;
  canApproveAdjustment: boolean;
  locations: Array<{ id: string; name: string; locationType: string }>;
  custodyAccounts: Array<{ id: string; locationId: string; accountType: string }>;
  adjustments: Array<{
    id: string;
    branchId: string;
    state: 'requested' | 'approved';
    reason: string | null;
    requestedAt: string | null;
    requestedBy: string;
    canReview: boolean;
  }>;
};

export class InventoryOperationsReadError extends Error {
  constructor(public readonly code: 'inventory_branch_forbidden' | 'inventory_operations_read_failed') {
    super(code);
    this.name = 'InventoryOperationsReadError';
  }
}

export async function loadInventoryOperationsReadModel(
  session: Session,
  branchId: string
): Promise<InventoryOperationsReadModel> {
  if (!session.branchIds.includes(branchId)) {
    throw new InventoryOperationsReadError('inventory_branch_forbidden');
  }

  const caller = await createClient();
  const [receive, requestAdjustment, approveAdjustment] = await Promise.all([
    caller.rpc('has_inventory_capability_v1', {
      p_salon_id: session.salonId, p_branch_id: branchId, p_capability: 'receive_delivery'
    }),
    caller.rpc('has_inventory_capability_v1', {
      p_salon_id: session.salonId, p_branch_id: branchId, p_capability: 'request_adjustment'
    }),
    caller.rpc('has_inventory_capability_v1', {
      p_salon_id: session.salonId, p_branch_id: branchId, p_capability: 'approve_adjustment'
    })
  ]);
  if (receive.error || requestAdjustment.error || approveAdjustment.error) {
    throw new InventoryOperationsReadError('inventory_operations_read_failed');
  }

  const canReceiveDelivery = receive.data === true;
  const canRequestAdjustment = requestAdjustment.data === true;
  const canApproveAdjustment = approveAdjustment.data === true;
  const db = admin();

  const [locationResult, custodyResult, adjustmentResult] = await Promise.all([
    canReceiveDelivery || canRequestAdjustment
      ? db.from('inventory_locations').select('id,name,location_type')
        .eq('salon_id', session.salonId).eq('branch_id', branchId).eq('active', true).order('name')
      : Promise.resolve({ data: [], error: null }),
    canReceiveDelivery || canRequestAdjustment
      ? db.from('inventory_custody_accounts').select('id,location_id,account_type')
        .eq('salon_id', session.salonId).eq('branch_id', branchId).eq('active', true)
      : Promise.resolve({ data: [], error: null }),
    canApproveAdjustment
      ? db.from('inventory_movement_headers')
        .select('id,branch_id,lifecycle_state,reason,requested_at,requested_by')
        .eq('salon_id', session.salonId).eq('branch_id', branchId)
        .eq('movement_type', 'adjustment').in('lifecycle_state', ['requested', 'approved'])
        .order('requested_at', { ascending: false }).limit(30)
      : Promise.resolve({ data: [], error: null })
  ]);

  if (locationResult.error || custodyResult.error || adjustmentResult.error) {
    throw new InventoryOperationsReadError('inventory_operations_read_failed');
  }

  const pending = adjustmentResult.data ?? [];
  const movementIds = pending.map((row) => row.id);
  const eventResult = movementIds.length
    ? await db.from('inventory_control_events').select('entity_id,metadata')
      .eq('salon_id', session.salonId).eq('entity_type', 'movement_header')
      .eq('event_type', 'adjustment.requested').in('entity_id', movementIds)
    : { data: [], error: null };
  if (eventResult.error) throw new InventoryOperationsReadError('inventory_operations_read_failed');
  const requestEvents = new Map((eventResult.data ?? []).map((event) => [
    event.entity_id,
    event.metadata as { estimated_value_minor?: number | string }
  ]));
  const reviewChecks = await Promise.all(pending.map(async (row) => {
    if (row.lifecycle_state !== 'requested') return [row.id, false] as const;
    const event = requestEvents.get(row.id);
    const amount = Number(event?.estimated_value_minor);
    if (!Number.isSafeInteger(amount) || amount < 0) return [row.id, false] as const;
    const check = await caller.rpc('inventory_can_approve_v1', {
      p_salon_id: session.salonId,
      p_branch_id: branchId,
      p_capability: 'approve_adjustment',
      p_requester_id: row.requested_by,
      p_amount_minor: amount
    });
    if (check.error) throw new InventoryOperationsReadError('inventory_operations_read_failed');
    return [row.id, check.data === true] as const;
  }));
  const canReviewById = new Map(reviewChecks);

  return {
    canReceiveDelivery,
    canRequestAdjustment,
    canApproveAdjustment,
    locations: (locationResult.data ?? []).map((row) => ({
      id: row.id, name: row.name, locationType: row.location_type
    })),
    custodyAccounts: (custodyResult.data ?? []).map((row) => ({
      id: row.id, locationId: row.location_id, accountType: row.account_type
    })),
    adjustments: (adjustmentResult.data ?? []).map((row) => ({
      id: row.id,
      branchId: row.branch_id,
      state: row.lifecycle_state as 'requested' | 'approved',
      reason: row.reason,
      requestedAt: row.requested_at,
      requestedBy: row.requested_by,
      canReview: canReviewById.get(row.id) ?? false
    }))
  };
}
