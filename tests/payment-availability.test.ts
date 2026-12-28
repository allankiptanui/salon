import { describe, expect, it } from 'vitest';
import { customerDepositMethodLabel, MPESA_ENABLED } from '../lib/salon/payment-availability';

describe('payment channel release controls', () => {
  it('keeps M-Pesa disabled until its separately approved release', () => {
    expect(MPESA_ENABLED).toBe(false);
  });

  it('directs customers to the currently supported deposit channel', () => {
    expect(customerDepositMethodLabel()).toBe('Cash at salon reception');
  });
});
