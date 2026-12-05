import { describe, expect, it } from 'vitest';
import { mpesaTimestamp, normalizeKenyanPhone } from '@/lib/mpesa-utils';

describe('normalizeKenyanPhone', () => {
  it.each([
    ['0712345678', '254712345678'],
    ['+254 712 345 678', '254712345678'],
    ['254112345678', '254112345678'],
    ['712345678', '254712345678']
  ])('normalizes %s', (input, expected) => {
    expect(normalizeKenyanPhone(input)).toBe(expected);
  });

  it.each(['071234567', '254812345678', '12345', ''])('rejects invalid phone %s', (input) => {
    expect(() => normalizeKenyanPhone(input)).toThrow('invalid_phone');
  });
});

describe('mpesaTimestamp', () => {
  it('formats time in Africa/Nairobi including date rollover', () => {
    expect(mpesaTimestamp(new Date('2026-01-01T21:30:00.000Z'))).toBe('20260102003000');
  });
});
