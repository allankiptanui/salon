import { describe, it, expect } from 'vitest';
import { dayRange, monthStart, nextActions } from '../lib/salon/staff';

describe('staff actions mirror database rules', () => {
  const past = '2026-12-01T08:00:00Z', future = '2026-12-09T08:00:00Z', now = new Date('2026-12-01T10:00:00Z');
  it('pending can be confirmed or declined', () => {
    expect(nextActions('pending', future, 'unpaid', now).map((a) => a.status)).toEqual(['cancelled']);
    expect(nextActions('pending', future, 'deposit_paid', now).map((a) => a.status)).toEqual(['confirmed', 'cancelled']);
  });
  it('confirmed future can be marked arrived or cancelled', () => {
    expect(nextActions('confirmed', future, 'deposit_paid', now).map((a) => a.status)).toEqual(['arrived', 'cancelled']);
  });
  it('confirmed started can be marked arrived, no-show or cancelled', () => {
    expect(nextActions('confirmed', past, 'deposit_paid', now).map((a) => a.status)).toEqual(['arrived', 'no_show', 'cancelled']);
  });
  it('moves appointments through arrival, waiting and service', () => {
    expect(nextActions('arrived', past, 'paid', now).map((a) => a.status)).toEqual(['waiting']);
    expect(nextActions('waiting', past, 'paid', now).map((a) => a.status)).toEqual(['in_service']);
  });
  it('requires full payment before showing complete action', () => {
    expect(nextActions('in_service', past, 'deposit_paid', now)).toEqual([]);
    expect(nextActions('in_service', past, 'paid', now).map((a) => a.status)).toEqual(['completed']);
  });
  it('terminal appointments have no actions; destructive actions are flagged', () => {
    expect(nextActions('completed', past, 'paid', now)).toEqual([]);
    expect(nextActions('cancelled', past, 'paid', now)).toEqual([]);
    expect(nextActions('confirmed', past, 'deposit_paid', now).find((a) => a.status === 'no_show')?.destructive).toBe(true);
  });
});

describe('Nairobi day ranges', () => {
  it('a Nairobi day starts at 21:00 UTC the day before', () => {
    expect(dayRange('2026-12-02')).toEqual(['2026-12-01T21:00:00.000Z', '2026-12-02T21:00:00.000Z']);
  });
  it('month start', () => {
    expect(monthStart('2026-12-17')).toBe('2026-11-30T21:00:00.000Z');
  });
});
