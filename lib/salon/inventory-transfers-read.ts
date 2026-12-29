import 'server-only';

import { admin } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type { Session } from '@/lib/session';

type JsonObject = Record<string, unknown>;
type ControlEvent = {
  id: string;
  branch_id: string;
  actor_id: string;
  event_type: string;
  entity_id: string;
  correlation_id: string | null;
  occurred_at: string;
  reason: string | null;
  metadata: JsonObject;
};

export type InventoryTransferLineRead = {
  lineNumber: number;
  variantId: string;
  batchId: string | null;
  quantityBase: string;
  sourceLocationId: string;
  sourceCustodyAccountId: string;
  destinationLocationId: string;
  destinationCustodyAccountId: string;
};

export type InventoryWrongItemRead = {
  id: string;
  lineNumber: number;
  receiptEventId: string;
  actualVariantId: string;
  actualBatchId: string | null;
  quantity: string;
  reason: string | null;
  quarantineLocationId: string;
  quarantineCustodyAccountId: string;
  identifiedBy: string;
  returnRequestEventId: string | null;
  returnRequestedBy: string | null;
  returnTarget: 'source_branch' | 'supplier' | null;
  supplierReference: string | null;
  returnRejectedBy: string | null;
  returnDispatchedBy: string | null;
  returnTransitLocationId: string | null;
  returnTransporterUserId: string | null;
  returnReceivedBy: string | null;
  returnReceiptReference: string | null;
};

export type InventoryTransferRead = {
  id: string;
  sourceBranchId: string;
  destinationBranchId: string;
  sourceBranchName: string;
  destinationBranchName: string;
  state: string;
  reason: string | null;
  requestedBy: string;
  requestedAt: string | null;
  requestEventId: string | null;
  requestLines: InventoryTransferLineRead[];
  sourceApprovedBy: string | null;
  destinationApprovedBy: string | null;
  dispatchedBy: string | null;
  receiptEventId: string | null;
  receiptRecordedBy: string | null;
  receiptLines: JsonObject[];
  reconciliationEventId: string | null;
  reconciliationSubmittedBy: string | null;
  reconciliationLines: JsonObject[];
  sourceReconciliationApprovedBy: string | null;
  destinationReconciliationApprovedBy: string | null;
  wrongItems: InventoryWrongItemRead[];
};

export type InventoryTransferReadModel = {
  branches: Array<{ id: string; name: string }>;
  locations: Array<{ id: string; branchId: string; branchName: string; name: string; locationType: string }>;
  custodyAccounts: Array<{ id: string; branchId: string; locationId: string; accountType: string; custodianUserId: string | null; externalReference: string | null }>;
  transfers: InventoryTransferRead[];
  capabilitiesByBranch: Record<string, string[]>;
  branchUsersByBranch: Record<string, Array<{ id: string; name: string; role: string }>>;
};

export class InventoryTransferReadError extends Error {
  constructor(public readonly code: 'inventory_branch_forbidden' | 'inventory_transfer_read_failed') {
    super(code);
    this.name = 'InventoryTransferReadError';
  }
}

const CAPABILITIES = [
  'request_transfer',
  'receive_transfer',
  'approve_transfer',
  'dispatch_transfer',
  'report_quality_issue',
  'approve_wrong_item_return'
] as const;

function objectValue(value: unknown): JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : {};
}

function textValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function scalarTextValue(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function requestLines(value: unknown): InventoryTransferLineRead[] {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    const line = objectValue(item);
    return {
      lineNumber: index + 1,
      variantId: textValue(line.variant_id),
      batchId: textValue(line.batch_id) || null,
      quantityBase: textValue(line.quantity_base),
      sourceLocationId: textValue(line.source_location_id),
      sourceCustodyAccountId: textValue(line.source_custody_account_id),
      destinationLocationId: textValue(line.destination_location_id),
      destinationCustodyAccountId: textValue(line.destination_custody_account_id)
    };
  }).filter((line) => line.variantId && line.quantityBase);
}

export async function loadInventoryTransferReadModel(
  session: Session,
  selectedBranchId: string
): Promise<InventoryTransferReadModel> {
  if (!session.branchIds.includes(selectedBranchId)) {
    throw new InventoryTransferReadError('inventory_branch_forbidden');
  }
  if (session.branchIds.length === 0) {
    return { branches: [], locations: [], custodyAccounts: [], transfers: [], capabilitiesByBranch: {}, branchUsersByBranch: {} };
  }

  const db = admin();
  const caller = await createClient();
  const [branchResult, locationResult, custodyResult, sourceResult, destinationResult, assignmentResult] = await Promise.all([
    db.from('salon_branches').select('id,name')
      .eq('salon_id', session.salonId).in('id', session.branchIds).eq('active', true).order('name'),
    db.from('inventory_locations').select('id,branch_id,name,location_type')
      .eq('salon_id', session.salonId).in('branch_id', session.branchIds).eq('active', true).order('name'),
    db.from('inventory_custody_accounts').select('id,branch_id,location_id,account_type,custodian_user_id,external_reference')
      .eq('salon_id', session.salonId).in('branch_id', session.branchIds).eq('active', true),
    db.from('inventory_movement_headers').select('id,source_branch_id,destination_branch_id,lifecycle_state,reason,requested_by,requested_at')
      .eq('salon_id', session.salonId).eq('movement_type', 'transfer')
      .in('source_branch_id', session.branchIds).order('requested_at', { ascending: false }).limit(50),
    db.from('inventory_movement_headers').select('id,source_branch_id,destination_branch_id,lifecycle_state,reason,requested_by,requested_at')
      .eq('salon_id', session.salonId).eq('movement_type', 'transfer')
      .in('destination_branch_id', session.branchIds).order('requested_at', { ascending: false }).limit(50),
    db.from('salon_branch_assignments').select('branch_id,user_id')
      .eq('salon_id', session.salonId).in('branch_id', session.branchIds).eq('active', true)
  ]);

  if (branchResult.error || locationResult.error || custodyResult.error || sourceResult.error || destinationResult.error || assignmentResult.error) {
    throw new InventoryTransferReadError('inventory_transfer_read_failed');
  }

  const branches = (branchResult.data ?? []).map((row) => ({ id: row.id, name: row.name }));
  const branchName = new Map(branches.map((row) => [row.id, row.name]));
  const locations = (locationResult.data ?? []).map((row) => ({
    id: row.id, branchId: row.branch_id, branchName: branchName.get(row.branch_id) ?? 'Branch',
    name: row.name, locationType: row.location_type
  }));
  const custodyAccounts = (custodyResult.data ?? []).map((row) => ({
    id: row.id, branchId: row.branch_id, locationId: row.location_id,
    accountType: row.account_type, custodianUserId: row.custodian_user_id,
    externalReference: row.external_reference
  }));
  const assignedUserIds = [...new Set((assignmentResult.data ?? []).map((row) => row.user_id))];
  const profileResult = assignedUserIds.length
    ? await db.from('profiles').select('id,full_name,role,suspended_at,deleted_at')
      .in('id', assignedUserIds).is('suspended_at', null).is('deleted_at', null)
    : { data: [], error: null };
  if (profileResult.error) throw new InventoryTransferReadError('inventory_transfer_read_failed');
  const profileById = new Map((profileResult.data ?? []).map((row) => [row.id, row]));
  const branchUsersByBranch: Record<string, Array<{ id: string; name: string; role: string }>> = {};
  for (const assignment of assignmentResult.data ?? []) {
    const profile = profileById.get(assignment.user_id);
    if (!profile || profile.role === 'customer') continue;
    const current = branchUsersByBranch[assignment.branch_id] ?? [];
    current.push({ id: profile.id, name: profile.full_name ?? profile.id.slice(0, 8), role: profile.role });
    branchUsersByBranch[assignment.branch_id] = current;
  }

  const headerMap = new Map<string, NonNullable<typeof sourceResult.data>[number]>();
  for (const row of [...(sourceResult.data ?? []), ...(destinationResult.data ?? [])]) headerMap.set(row.id, row);
  const headers = [...headerMap.values()].filter((row) =>
    row.source_branch_id === selectedBranchId || row.destination_branch_id === selectedBranchId);
  const ids = headers.map((row) => row.id);

  const [eventResult, capabilityResults] = await Promise.all([
    ids.length
      ? db.from('inventory_control_events')
        .select('id,branch_id,actor_id,event_type,entity_id,correlation_id,occurred_at,reason,metadata')
        .eq('salon_id', session.salonId).eq('entity_type', 'movement_header').in('entity_id', ids)
        .order('occurred_at', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    Promise.all(session.branchIds.flatMap((branchId) => CAPABILITIES.map(async (capability) => {
      const result = await caller.rpc('has_inventory_capability_v1', {
        p_salon_id: session.salonId, p_branch_id: branchId, p_capability: capability
      });
      return { branchId, capability, allowed: !result.error && result.data === true, failed: !!result.error };
    })))
  ]);

  if (eventResult.error || capabilityResults.some((item) => item.failed)) {
    throw new InventoryTransferReadError('inventory_transfer_read_failed');
  }

  const events = (eventResult.data ?? []) as unknown as ControlEvent[];
  const eventsByMovement = new Map<string, ControlEvent[]>();
  for (const event of events) {
    const current = eventsByMovement.get(event.entity_id) ?? [];
    current.push(event);
    eventsByMovement.set(event.entity_id, current);
  }
  const wrongItemIds = events.filter((event) => event.event_type === 'transfer.wrong_item_identified').map((event) => event.id);
  const returnEventsResult = wrongItemIds.length
    ? await db.from('inventory_control_events')
      .select('id,branch_id,actor_id,event_type,entity_id,correlation_id,occurred_at,reason,metadata')
      .eq('salon_id', session.salonId).in('correlation_id', wrongItemIds)
      .in('event_type', [
        'transfer.wrong_item_return_submitted',
        'transfer.wrong_item_return_approved',
        'transfer.wrong_item_return_rejected',
        'transfer.wrong_item_return_dispatched',
        'transfer.wrong_item_return_received'
      ]).order('occurred_at', { ascending: true })
    : { data: [], error: null };
  if (returnEventsResult.error) throw new InventoryTransferReadError('inventory_transfer_read_failed');
  const returnEvents = (returnEventsResult.data ?? []) as unknown as ControlEvent[];

  const capabilitySets = new Map<string, Set<string>>();
  for (const item of capabilityResults) {
    if (!item.allowed) continue;
    const current = capabilitySets.get(item.branchId) ?? new Set<string>();
    current.add(item.capability);
    capabilitySets.set(item.branchId, current);
  }
  const capabilitiesByBranch = Object.fromEntries([...capabilitySets.entries()].map(([id, values]) => [id, [...values]]));

  const transfers = headers.map((header): InventoryTransferRead => {
    const ledger = eventsByMovement.get(header.id) ?? [];
    const first = (type: string) => ledger.find((event) => event.event_type === type) ?? null;
    const request = first('transfer.requested');
    const sourceApproval = first('transfer.source_approved');
    const destinationApproval = first('transfer.destination_approved');
    const dispatch = first('transfer.dispatched');
    const receipt = [...ledger].reverse().find((event) => event.event_type === 'transfer.receipt_recorded') ?? null;
    const reconciliation = [...ledger].reverse().find((event) => event.event_type === 'transfer.reconciliation_submitted') ?? null;
    const sourceReconciliation = [...ledger].reverse().find((event) => event.event_type === 'transfer.reconciliation_source_approved') ?? null;
    const destinationReconciliation = [...ledger].reverse().find((event) => event.event_type === 'transfer.reconciliation_destination_approved') ?? null;
    const wrongItems = ledger.filter((event) => event.event_type === 'transfer.wrong_item_identified').map((identified): InventoryWrongItemRead => {
      const related = returnEvents.filter((event) => event.metadata.wrong_item_event_id === identified.id
        || event.correlation_id === identified.id);
      const request = related.find((event) => event.event_type === 'transfer.wrong_item_return_submitted') ?? null;
      const rejected = related.find((event) => event.event_type === 'transfer.wrong_item_return_rejected') ?? null;
      const dispatched = related.find((event) => event.event_type === 'transfer.wrong_item_return_dispatched') ?? null;
      const received = related.find((event) => event.event_type === 'transfer.wrong_item_return_received') ?? null;
      return {
        id: identified.id,
        lineNumber: Number(identified.metadata.line_number ?? 0),
        receiptEventId: textValue(identified.metadata.receipt_event_id),
        actualVariantId: textValue(identified.metadata.actual_variant_id),
        actualBatchId: textValue(identified.metadata.actual_batch_id) || null,
        quantity: scalarTextValue(identified.metadata.quantity),
        reason: identified.reason,
        quarantineLocationId: textValue(identified.metadata.quarantine_location_id),
        quarantineCustodyAccountId: textValue(identified.metadata.quarantine_custody_account_id),
        identifiedBy: identified.actor_id,
        returnRequestEventId: request?.id ?? null,
        returnRequestedBy: request?.actor_id ?? null,
        returnTarget: request && (request.metadata.return_target === 'source_branch' || request.metadata.return_target === 'supplier')
          ? request.metadata.return_target : null,
        supplierReference: request ? textValue(request.metadata.supplier_reference) || null : null,
        returnRejectedBy: rejected?.actor_id ?? null,
        returnDispatchedBy: dispatched?.actor_id ?? null,
        returnTransitLocationId: dispatched ? textValue(dispatched.metadata.transit_location_id) || null : null,
        returnTransporterUserId: dispatched ? textValue(dispatched.metadata.transporter_user_id) || null : null,
        returnReceivedBy: received?.actor_id ?? null,
        returnReceiptReference: received ? textValue(received.metadata.receipt_reference) || null : null
      };
    });
    return {
      id: header.id,
      sourceBranchId: header.source_branch_id,
      destinationBranchId: header.destination_branch_id,
      sourceBranchName: branchName.get(header.source_branch_id) ?? 'Source branch',
      destinationBranchName: branchName.get(header.destination_branch_id) ?? 'Destination branch',
      state: header.lifecycle_state,
      reason: header.reason,
      requestedBy: header.requested_by,
      requestedAt: header.requested_at,
      requestEventId: request?.id ?? null,
      requestLines: request ? requestLines(request.metadata.lines) : [],
      sourceApprovedBy: sourceApproval?.actor_id ?? null,
      destinationApprovedBy: destinationApproval?.actor_id ?? null,
      dispatchedBy: dispatch?.actor_id ?? null,
      receiptEventId: receipt?.id ?? null,
      receiptRecordedBy: receipt?.actor_id ?? null,
      receiptLines: Array.isArray(receipt?.metadata.lines) ? receipt.metadata.lines.map(objectValue) : [],
      reconciliationEventId: reconciliation?.id ?? null,
      reconciliationSubmittedBy: reconciliation?.actor_id ?? null,
      reconciliationLines: Array.isArray(reconciliation?.metadata.lines) ? reconciliation.metadata.lines.map(objectValue) : [],
      sourceReconciliationApprovedBy: sourceReconciliation?.actor_id ?? null,
      destinationReconciliationApprovedBy: destinationReconciliation?.actor_id ?? null,
      wrongItems
    };
  });

  return { branches, locations, custodyAccounts, transfers, capabilitiesByBranch, branchUsersByBranch };
}
