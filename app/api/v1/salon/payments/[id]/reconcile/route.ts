import { fail } from '@/lib/api';
import { MPESA_ENABLED } from '@/lib/salon/payment-availability';

export async function POST() {
  if (!MPESA_ENABLED) {
    return fail(503, 'mpesa_disabled', 'M-Pesa reconciliation is disabled pending payment acceptance.');
  }
  return fail(503, 'mpesa_unavailable', 'M-Pesa reconciliation is not configured.');
}
