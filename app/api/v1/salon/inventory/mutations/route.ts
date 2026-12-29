import { inventoryMutationBody, inventoryMutationFailure, toInventoryRpcCall } from '@/lib/salon/inventory-mutation-contract';
import { createClient } from '@/lib/supabase/server';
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
  const call = toInventoryRpcCall(input, session.salonId);
  if (call.requiredBranchIds.some((branchId) => !session.branchIds.includes(branchId))) {
    return fail(403, 'inventory_branch_forbidden', 'You are not assigned to the selected inventory branch.');
  }

  const caller = await createClient();
  // The database capability function runs under this user's cookie-authenticated JWT.
  // The mutation RPC repeats its own authorization checks and is the final authority.
  const capabilityByOperation = input.operation === 'receive_delivery'
    ? { branchId: input.branchId, capability: 'receive_delivery' }
    : input.operation === 'request_adjustment'
      ? { branchId: input.branchId, capability: 'request_adjustment' }
      : null;
  if (capabilityByOperation) {
    const { data, error } = await caller.rpc('has_inventory_capability_v1', {
      p_salon_id: session.salonId,
      p_branch_id: capabilityByOperation.branchId,
      p_capability: capabilityByOperation.capability
    });
    if (error) {
      console.error('[inventory-mutation] capability check failed', { code: error.code });
      return fail(503, 'inventory_authorization_unavailable', 'Inventory authorization could not be verified.');
    }
    if (data !== true) return fail(403, 'inventory_operation_forbidden', 'Your inventory permissions do not allow this operation.');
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

  const status = input.operation === 'receive_delivery' ? 201
    : input.operation === 'request_adjustment' ? 202 : 200;
  return ok(data, status);
}
