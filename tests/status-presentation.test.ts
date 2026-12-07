import { describe, expect, it } from 'vitest';
import { statusPresentation } from '@/lib/salon/status-presentation';

describe('shared status presentation', () => {
  it('uses consistent appointment lifecycle labels', () => {
    expect(statusPresentation('in_service')).toEqual({ label: 'In service', tone: 'info' });
    expect(statusPresentation('no_show')).toEqual({ label: 'No-show', tone: 'danger' });
    expect(statusPresentation('arrived')).toEqual({ label: 'Arrived', tone: 'info' });
  });

  it('distinguishes partial deposits, paid deposits and refunds', () => {
    expect(statusPresentation('unpaid')).toEqual({ label: 'Unpaid', tone: 'neutral' });
    expect(statusPresentation('deposit_paid')).toEqual({ label: 'Deposit paid', tone: 'success' });
    expect(statusPresentation('succeeded')).toEqual({ label: 'Succeeded', tone: 'success' });
    expect(statusPresentation('partially_paid')).toEqual({ label: 'Partially paid', tone: 'warning' });
    expect(statusPresentation('refund_pending')).toEqual({ label: 'Refund pending', tone: 'warning' });
  });

  it('provides a safe neutral fallback for unknown statuses', () => {
    expect(statusPresentation('custom_state')).toEqual({ label: 'custom state', tone: 'neutral' });
  });
});
