import { describe, expect, it } from 'vitest';
import { calculateNetShiftMinutes } from '../lib/salon/workforce';

describe('workforce net shift calculation', () => {
  const start = '2026-12-07T06:00:00.000Z';
  const end = '2026-12-07T15:00:00.000Z';

  it('subtracts recorded breaks once from a closed shift', () => {
    expect(calculateNetShiftMinutes(start, end, [
      { started_at: '2026-12-07T10:00:00.000Z', ended_at: '2026-12-07T10:30:00.000Z' },
      { started_at: '2026-12-07T13:00:00.000Z', ended_at: '2026-12-07T13:15:00.000Z' }
    ], 45)).toBe(495);
  });

  it('uses the legacy break summary when no detailed break rows exist', () => {
    expect(calculateNetShiftMinutes(start, end, [], 45)).toBe(495);
  });

  it('does not double-subtract overlapping break intervals', () => {
    expect(calculateNetShiftMinutes(start, end, [
      { started_at: '2026-12-07T10:00:00.000Z', ended_at: '2026-12-07T10:30:00.000Z' },
      { started_at: '2026-12-07T10:15:00.000Z', ended_at: '2026-12-07T10:45:00.000Z' }
    ])).toBe(510);
  });

  it('clips breaks to the shift and never returns negative time', () => {
    expect(calculateNetShiftMinutes(start, end, [
      { started_at: '2026-12-07T05:00:00.000Z', ended_at: '2026-12-07T16:00:00.000Z' }
    ])).toBe(0);
  });

  it('returns zero for invalid or reversed shift intervals', () => {
    expect(calculateNetShiftMinutes(end, start, [])).toBe(0);
  });
});
