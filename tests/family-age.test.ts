import { describe, expect, it } from 'vitest';
import { calculateAgeOnDate } from '@/lib/salon/family';

describe('calculateAgeOnDate', () => {
  it('does not count the birthday until the appointment date reaches it', () => {
    expect(calculateAgeOnDate('2010-12-08', '2026-12-07')).toBe(15);
    expect(calculateAgeOnDate('2010-12-08', '2026-12-08')).toBe(16);
  });

  it('handles a birthday earlier in the appointment year', () => {
    expect(calculateAgeOnDate('2010-03-12', '2026-06-01')).toBe(16);
  });

  it('rejects malformed, future and unsupported dates', () => {
    expect(calculateAgeOnDate('2010-02-30', '2026-06-01')).toBeNull();
    expect(calculateAgeOnDate('2027-01-01', '2026-06-01')).toBeNull();
    expect(calculateAgeOnDate('1890-01-01', '2026-06-01')).toBeNull();
    expect(calculateAgeOnDate('2010/01/01', '2026-06-01')).toBeNull();
  });
});
