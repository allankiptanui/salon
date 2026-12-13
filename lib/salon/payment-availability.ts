/**
 * Payment channels intentionally released for the current local acceptance phase.
 * M-Pesa/Daraja remains disabled until its separate final implementation and approval.
 */
export const MPESA_ENABLED = false;

export function customerDepositMethodLabel(): string {
  return 'Cash at salon reception';
}
