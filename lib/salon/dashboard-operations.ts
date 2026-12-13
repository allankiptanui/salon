export type CashOperationEntry = {
  entry_type: string;
  direction: 'in' | 'out';
  amount: number;
};
export type CashReconciliation = {
  variance: number;
};

export type CashOperationsSummary = {
  collections: number;
  expenses: number;
  refunds: number;
  reconciliationCount: number;
  variance: number;
  varianceDays: number;
};

export function summarizeCashOperations(
  entries: CashOperationEntry[],
  reconciliations: CashReconciliation[]
): CashOperationsSummary {
  const total = (type: string) => entries
    .filter((entry) => entry.entry_type === type && Number.isSafeInteger(entry.amount) && entry.amount >= 0)
    .reduce((sum, entry) => sum + entry.amount, 0);
  const validReconciliations = reconciliations.filter((row) => Number.isSafeInteger(row.variance));
  return {
    collections: entries
      .filter((entry) => entry.entry_type === 'payment' && entry.direction === 'in' && Number.isSafeInteger(entry.amount) && entry.amount >= 0)
      .reduce((sum, entry) => sum + entry.amount, 0),
    expenses: total('expense'),
    refunds: total('refund'),
    reconciliationCount: validReconciliations.length,
    variance: validReconciliations.reduce((sum, row) => sum + row.variance, 0),
    varianceDays: validReconciliations.filter((row) => row.variance !== 0).length
  };
}
