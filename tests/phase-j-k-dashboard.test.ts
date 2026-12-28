import { describe, expect, it } from 'vitest';
import { summarizeCashOperations } from '@/lib/salon/dashboard-operations';

describe('management dashboard cash controls', () => {
  it('separates cash collections, expenses, refunds and reconciled variances', () => {
    const result = summarizeCashOperations([
      { entry_type: 'payment', direction: 'in', amount: 2500 },
      { entry_type: 'payment', direction: 'in', amount: 1500 },
      { entry_type: 'expense', direction: 'out', amount: 600 },
      { entry_type: 'refund', direction: 'out', amount: 300 },
      { entry_type: 'cash_drop', direction: 'out', amount: 1000 }
    ], [{ variance: 0 }, { variance: -50 }, { variance: 25 }]);
    expect(result).toEqual({
      collections: 4000, expenses: 600, refunds: 300,
      reconciliationCount: 3, variance: -25, varianceDays: 2
    });
  });

  it('does not count non-payment inflows as sales collections', () => {
    const result = summarizeCashOperations([
      { entry_type: 'adjustment', direction: 'in', amount: 700 },
      { entry_type: 'payment', direction: 'out', amount: 100 },
      { entry_type: 'payment', direction: 'in', amount: 900 }
    ], []);
    expect(result.collections).toBe(900);
    expect(result.expenses).toBe(0);
    expect(result.reconciliationCount).toBe(0);
  });

  it('ignores malformed monetary rows rather than corrupting totals', () => {
    const result = summarizeCashOperations([
      { entry_type: 'payment', direction: 'in', amount: 200 },
      { entry_type: 'payment', direction: 'in', amount: -100 },
      { entry_type: 'expense', direction: 'out', amount: Number.NaN }
    ], [{ variance: 10.5 }, { variance: 0 }]);
    expect(result.collections).toBe(200);
    expect(result.expenses).toBe(0);
    expect(result.reconciliationCount).toBe(1);
    expect(result.variance).toBe(0);
    expect(result.varianceDays).toBe(0);
  });
});
