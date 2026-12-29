import 'server-only';

export function inventoryTransferMutationsEnabled(): boolean {
  return process.env.INVENTORY_TRANSFER_MUTATIONS_ENABLED === 'true';
}
