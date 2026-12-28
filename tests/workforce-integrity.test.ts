import { describe, expect, it } from 'vitest';
import { calculateNetShiftMinutes } from '../lib/salon/workforce';

describe('workforce net shift calculation', () => {
  const start = '2026-12-07T06:00:00.000Z';
  const end = '2026-12-07T15:00:00.000Z';

  it('keeps the first 40 minutes of recorded breaks paid and deducts only the excess', () => {
    expect(calculateNetShiftMinutes(start, end, [
      { started_at: '2026-12-07T10:00:00.000Z', ended_at: '2026-12-07T10:30:00.000Z' },
      { started_at: '2026-12-07T13:00:00.000Z', ended_at: '2026-12-07T13:15:00.000Z' }
    ], 45)).toBe(535);
  });

  it('applies the 40-minute paid allowance to legacy break summaries', () => {
    expect(calculateNetShiftMinutes(start, end, [], 45)).toBe(535);
  });

  it('does not double-subtract overlapping break intervals', () => {
    expect(calculateNetShiftMinutes(start, end, [
      { started_at: '2026-12-07T10:00:00.000Z', ended_at: '2026-12-07T10:30:00.000Z' },
      { started_at: '2026-12-07T10:15:00.000Z', ended_at: '2026-12-07T10:45:00.000Z' }
    ])).toBe(535);
  });

  it('clips breaks to the shift and never returns negative time', () => {
    expect(calculateNetShiftMinutes(start, end, [
      { started_at: '2026-12-07T05:00:00.000Z', ended_at: '2026-12-07T16:00:00.000Z' }
    ])).toBe(40);
  });

  it('does not deduct any of the first 40 minutes of breaks', () => {
    expect(calculateNetShiftMinutes(start, end, [
      { started_at: '2026-12-07T10:00:00.000Z', ended_at: '2026-12-07T10:20:00.000Z' },
      { started_at: '2026-12-07T13:00:00.000Z', ended_at: '2026-12-07T13:20:00.000Z' }
    ])).toBe(540);
  });

  it('deducts only minutes above the paid 40-minute allowance', () => {
    expect(calculateNetShiftMinutes(start, end, [
      { started_at: '2026-12-07T10:00:00.000Z', ended_at: '2026-12-07T10:40:00.000Z' },
      { started_at: '2026-12-07T13:00:00.000Z', ended_at: '2026-12-07T13:25:00.000Z' }
    ])).toBe(515);
  });

  it('returns zero for invalid or reversed shift intervals', () => {
    expect(calculateNetShiftMinutes(end, start, [])).toBe(0);
  });
});
