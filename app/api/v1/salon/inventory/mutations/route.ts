import { inventoryMutationBody, inventoryMutationFailure, toInventoryRpcCall } from '@/lib/salon/inventory-mutation-contract';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { inventoryTransferMutationsEnabled } from '@/lib/salon/inventory-transfer-feature';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';
import { fail, ok } from '@/lib/api';

export const runtime = 'nodejs';

const MAX_BODY_BYTES = 64 * 1024;
const MUTATION_ROLES = ['staff', 'receptionist', 'manager', 'admin'] as const;

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');
  if (!MUTATION_ROLES.includes(session.role as (typeof MUTATION_ROLES)[number])) {
    return fail(403, 'forbidden', 'Inventory operations are not available for this account.');
  }
  if (!(await rateLimit(`${session.userId}:inventory-mutation`, 20, 60_000))) {
    return fail(429, 'rate_limited', 'Too many inventory operations. Slow down.');
  }

  const reader = request.body?.getReader();
  if (!reader) return fail(400, 'invalid_json', 'The request body is required.');
  const chunks: Uint8Array[] = [];
  let bodyBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bodyBytes += value.byteLength;
    if (bodyBytes > MAX_BODY_BYTES) {
      await reader.cancel();
      return fail(413, 'request_too_large', 'The inventory request is too large.');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(bodyBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let body: unknown;
  try {
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    body = JSON.parse(raw);
  } catch {
    return fail(400, 'invalid_json', 'The request body must be valid UTF-8 JSON.');
  }

  const parsed = inventoryMutationBody.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid_inventory_operation', 'Check the inventory operation details.');
  const input = parsed.data;
  const isTransferOperation = input.operation === 'request_transfer'
    || input.operation === 'approve_transfer'
    || input.operation === 'dispatch_transfer'
    || input.operation === 'receive_transfer'
    || input.operation === 'submit_transfer_reconciliation'
    || input.operation === 'approve_transfer_reconciliation'
    || input.operation === 'identify_transfer_wrong_item'
    || input.operation === 'submit_wrong_item_return'
    || input.operation === 'review_dispatch_wrong_item_return'
    || input.operation === 'confirm_wrong_item_return_receipt';
  if (isTransferOperation && !inventoryTransferMutationsEnabled()) {
    return fail(503, 'inventory_transfer_unavailable', 'Inter-branch transfer operations are not enabled yet.');
  }
  const call = toInventoryRpcCall(input, session.salonId);
  let requiredBranchIds = [...call.requiredBranchIds];
  let wrongItemReturnTarget: string | null = null;
  const caller = await createClient();

  if (input.operation === 'approve_transfer'
    || input.operation === 'dispatch_transfer'
    || input.operation === 'receive_transfer'
    || input.operation === 'submit_transfer_reconciliation'
    || input.operation === 'approve_transfer_reconciliation') {
    const { data: movement, error: movementError } = await admin()
      .from('inventory_movement_headers')
      .select('source_branch_id,destination_branch_id')
      .eq('salon_id', session.salonId)
      .eq('id', input.movementId)
      .eq('movement_type', 'transfer')
      .maybeSingle();
    if (movementError) {
      console.error('[inventory-mutation] transfer scope lookup failed', { code: movementError.code });
      return fail(503, 'inventory_authorization_unavailable', 'Transfer branch access could not be verified.');
    }
    if (!movement) return fail(404, 'inventory_transfer_not_found', 'The transfer could not be found.');
    if (input.operation === 'approve_transfer' || input.operation === 'approve_transfer_reconciliation') {
      requiredBranchIds = [input.branchSide === 'source' ? movement.source_branch_id : movement.destination_branch_id];
    } else if (input.operation === 'dispatch_transfer') {
      requiredBranchIds = [movement.source_branch_id];
    } else if (input.operation === 'receive_transfer') {
      requiredBranchIds = [movement.destination_branch_id];
    } else {
      requiredBranchIds = [movement.source_branch_id, movement.destination_branch_id];
    }
  }

  if (input.operation === 'identify_transfer_wrong_item') {
    const { data: movement, error } = await admin()
      .from('inventory_movement_headers')
      .select('destination_branch_id')
      .eq('salon_id', session.salonId).eq('id', input.transferId)
      .eq('movement_type', 'transfer').maybeSingle();
    if (error) return fail(503, 'inventory_authorization_unavailable', 'Transfer branch access could not be verified.');
    if (!movement) return fail(404, 'inventory_transfer_not_found', 'The transfer could not be found.');
    requiredBranchIds = [movement.destination_branch_id];
  } else if (input.operation === 'submit_wrong_item_return') {
    const { data: event, error } = await admin()
      .from('inventory_control_events').select('branch_id')
      .eq('salon_id', session.salonId).eq('id', input.wrongItemEventId)
      .eq('event_type', 'transfer.wrong_item_identified').maybeSingle();
    if (error) return fail(503, 'inventory_authorization_unavailable', 'Wrong-item branch access could not be verified.');
    if (!event) return fail(404, 'inventory_wrong_item_not_found', 'The wrong-item record could not be found.');
    requiredBranchIds = [event.branch_id];
  } else if (input.operation === 'review_dispatch_wrong_item_return'
    || input.operation === 'confirm_wrong_item_return_receipt') {
    const { data: event, error } = await admin()
      .from('inventory_control_events').select('branch_id,metadata')
      .eq('salon_id', session.salonId).eq('id', input.requestEventId)
      .eq('event_type', 'transfer.wrong_item_return_submitted').maybeSingle();
    if (error) return fail(503, 'inventory_authorization_unavailable', 'Wrong-item return branch access could not be verified.');
    if (!event) return fail(404, 'inventory_wrong_item_return_not_found', 'The wrong-item return request could not be found.');
    const metadata = event.metadata && typeof event.metadata === 'object'
      ? event.metadata as unknown as Record<string, unknown> : {};
    wrongItemReturnTarget = typeof metadata.return_target === 'string' ? metadata.return_target : null;
    if (input.operation === 'review_dispatch_wrong_item_return') {
      requiredBranchIds = [event.branch_id];
    } else {
      const branchId = wrongItemReturnTarget === 'source_branch'
        ? metadata.source_branch_id : metadata.destination_branch_id;
      if (typeof branchId !== 'string') {
        return fail(503, 'inventory_authorization_unavailable', 'Wrong-item return destination could not be verified.');
      }
      requiredBranchIds = [branchId];
    }
  }

  if (requiredBranchIds.some((branchId) => !session.branchIds.includes(branchId))) {
    return fail(403, 'inventory_branch_forbidden', 'You are not assigned to every required inventory branch.');
  }

  // Capability preflight improves API feedback. The database mutation RPC
  // repeats all checks under this user's cookie-authenticated JWT.
  const requirements: Array<{ branchId: string; capability: string }> = [];
  if (input.operation === 'receive_delivery') {
    requirements.push({ branchId: input.branchId, capability: 'receive_delivery' });
  } else if (input.operation === 'request_adjustment') {
    requirements.push({ branchId: input.branchId, capability: 'request_adjustment' });
  } else if (input.operation === 'request_transfer') {
    requirements.push(
      { branchId: input.sourceBranchId, capability: 'request_transfer' },
      { branchId: input.destinationBranchId, capability: 'receive_transfer' }
    );
  } else if (input.operation === 'approve_transfer' || input.operation === 'approve_transfer_reconciliation') {
    requirements.push({
      branchId: requiredBranchIds[0],
      capability: 'approve_transfer'
    });
  } else if (input.operation === 'dispatch_transfer') {
    requirements.push({ branchId: requiredBranchIds[0], capability: 'dispatch_transfer' });
  } else if (input.operation === 'receive_transfer') {
    requirements.push({ branchId: requiredBranchIds[0], capability: 'receive_transfer' });
  } else if (input.operation === 'submit_transfer_reconciliation') {
    requirements.push(
      { branchId: requiredBranchIds[0], capability: 'approve_transfer' },
      { branchId: requiredBranchIds[1], capability: 'approve_transfer' }
    );
  } else if (input.operation === 'identify_transfer_wrong_item') {
    requirements.push(
      { branchId: requiredBranchIds[0], capability: 'receive_transfer' },
      { branchId: requiredBranchIds[0], capability: 'report_quality_issue' }
    );
  } else if (input.operation === 'submit_wrong_item_return') {
    requirements.push({ branchId: requiredBranchIds[0], capability: 'report_quality_issue' });
  } else if (input.operation === 'review_dispatch_wrong_item_return') {
    requirements.push({ branchId: requiredBranchIds[0], capability: 'approve_wrong_item_return' });
  } else if (input.operation === 'confirm_wrong_item_return_receipt') {
    if (wrongItemReturnTarget === 'source_branch') {
      requirements.push(
        { branchId: requiredBranchIds[0], capability: 'receive_transfer' },
        { branchId: requiredBranchIds[0], capability: 'report_quality_issue' }
      );
    } else if (wrongItemReturnTarget === 'supplier') {
      requirements.push({ branchId: requiredBranchIds[0], capability: 'approve_wrong_item_return' });
    } else {
      return fail(503, 'inventory_authorization_unavailable', 'Wrong-item return target could not be verified.');
    }
  }

  for (const requirement of requirements) {
    const { data, error } = await caller.rpc('has_inventory_capability_v1', {
      p_salon_id: session.salonId,
      p_branch_id: requirement.branchId,
      p_capability: requirement.capability
    });
    if (error) {
      console.error('[inventory-mutation] capability check failed', { code: error.code });
      return fail(503, 'inventory_authorization_unavailable', 'Inventory authorization could not be verified.');
    }
    if (data !== true) {
      return fail(403, 'inventory_operation_forbidden', 'Your inventory permissions do not allow this operation.');
    }
  }

  const rpc = caller.rpc as unknown as (
    name: string, args: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>;
  const { data, error } = await rpc(call.name, call.args);
  if (error) {
    const failure = inventoryMutationFailure(error.message);
    console.error('[inventory-mutation] RPC failed', {
      operation: input.operation,
      rpc: call.name,
      database_code: error.code ?? 'unknown',
      failure_code: failure.code
    });
    return fail(failure.status, failure.code, failure.message);
  }

  const status = input.operation === 'receive_delivery' || input.operation === 'request_transfer' ? 201
    : input.operation === 'request_adjustment' || input.operation === 'submit_transfer_reconciliation' ? 202 : 200;
  return ok(data, status);
}
