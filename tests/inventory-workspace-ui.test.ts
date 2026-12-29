import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const page = readFileSync('app/app/[role]/inventory/page.tsx', 'utf8');
const catalogue = readFileSync('components/inventory/inventory-product-catalogue.tsx', 'utf8');
const operations = readFileSync('components/inventory/inventory-operations.tsx', 'utf8');
const transfers = readFileSync('components/inventory/inventory-transfer-operations.tsx', 'utf8');
const mutations = readFileSync('app/api/v1/salon/inventory/mutations/route.ts', 'utf8');

describe('Branch inventory workspace UI', () => {
  it('keeps server-resolved role and branch-scoped reads', () => {
    expect(page).toContain("requireRole(['staff', 'receptionist', 'manager', 'admin'])");
    expect(page).toContain('loadInventoryReadModel(session, { branchId, search, page })');
    expect(page).toContain('loadInventoryOperationsReadModel(session, model.branchId)');
    expect(page).toContain('loadInventoryTransferReadModel(session, model.branchId)');
    expect(page).toContain('Branch scope is validated against your assigned branches on the server');
  });

  it('keeps product filters explicitly limited to the loaded server page', () => {
    expect(catalogue).toContain('Category and stock-state filters apply to the currently loaded server page');
    expect(catalogue).toContain('<caption className="sr-only">');
    expect(catalogue).toContain('md:hidden');
  });

  it('keeps receipt posting separate from adjustment request and review/post steps', () => {
    expect(operations).toContain("operation: 'receive_delivery'");
    expect(operations).toContain("operation: 'request_adjustment'");
    expect(operations).toContain("operation: 'review_adjustment'");
    expect(operations).toContain("operation: 'post_adjustment'");
    expect(operations).toContain('idempotencyKey');
    expect(operations).toContain('You submitted this request; a different authorized person must review and post it.');
  });

  it('keeps transfer dual approval, dispatch, receipt and reconciliation steps distinct', () => {
    expect(transfers).toContain("operation: 'request_transfer'");
    expect(transfers).toContain("operation: 'approve_transfer'");
    expect(transfers).toContain("operation: 'dispatch_transfer'");
    expect(transfers).toContain("operation: 'receive_transfer'");
    expect(transfers).toContain("operation: 'submit_transfer_reconciliation'");
    expect(transfers).toContain("operation: 'approve_transfer_reconciliation'");
    expect(transfers).toContain('awaitingApproval');
    expect(transfers).toContain('awaitingReconciliation');
  });

  it('keeps transfer operations feature-gated and avoids direct table mutations', () => {
    expect(page).toContain('inventoryTransferMutationsEnabled()');
    expect(page).toContain('Transfer operations are not enabled');
    expect(operations).not.toContain('.from(');
    expect(transfers).not.toContain('.from(');
    expect(mutations).toContain('toInventoryRpcCall');
  });
});
