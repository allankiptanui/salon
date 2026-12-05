import { describe, it, expect } from 'vitest';
import { dayRange, monthStart, nextActions } from '../lib/salon/staff';

describe('staff actions mirror database rules', () => {
  const past = '2026-12-01T08:00:00Z', future = '2026-12-09T08:00:00Z', now = new Date('2026-12-01T10:00:00Z');
  it('pending can be confirmed or declined', () => {
    expect(nextActions('pending', future, now).map((a) => a.status)).toEqual(['confirmed', 'cancelled']);
  });
  it('confirmed future can only be cancelled', () => {
    expect(nextActions('confirmed', future, now).map((a) => a.status)).toEqual(['cancelled']);
  });
  it('confirmed started can be completed, no-show or cancelled', () => {
    expect(nextActions('confirmed', past, now).map((a) => a.status)).toEqual(['completed', 'no_show', 'cancelled']);
  });
  it('finished appointments have no actions; destructive ones are flagged', () => {
    expect(nextActions('completed', past, now)).toEqual([]);
    expect(nextActions('cancelled', past, now)).toEqual([]);
    expect(nextActions('confirmed', past, now).find((a) => a.status === 'completed')?.destructive).toBe(false);
    expect(nextActions('confirmed', past, now).find((a) => a.status === 'no_show')?.destructive).toBe(true);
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
