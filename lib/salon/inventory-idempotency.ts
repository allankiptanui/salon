import { createHash } from 'node:crypto';
import { canonicalInventoryRequest } from './inventory-domain';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OPERATION = /^[a-z][a-z0-9_.:-]{0,79}$/;

export function createInventoryRequestSha256(input: {
  actorId: string;
  operation: string;
  payload: unknown;
}): string {
  if (!UUID.test(input.actorId)) throw new Error('invalid_inventory_actor');
  if (!OPERATION.test(input.operation)) throw new Error('invalid_inventory_operation');
  const canonical = canonicalInventoryRequest({
    actorId: input.actorId.toLowerCase(),
    operation: input.operation,
    payload: input.payload
  });
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}
