import { describe, it, expect } from 'vitest';
import { addDays, canCancel, fmtTime, nairobiToday } from '../lib/salon/dates';
import { normalizeKePhone } from '../lib/salon/phone';
import { profileBody, readBody } from '../lib/salon-schemas';

describe('nairobi dates', () => {
  it('uses Nairobi calendar day, not UTC', () => {
    expect(nairobiToday(new Date('2026-12-01T22:00:00Z'))).toBe('2026-12-02');
    expect(nairobiToday(new Date('2026-12-01T20:59:00Z'))).toBe('2026-12-01');
  });
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('formats times in Nairobi', () => {
    expect(fmtTime('2026-12-01T06:00:00Z')).toBe('09:00');
  });
});

describe('cancellation rule (mirrors database)', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  it('allows >= 2h ahead for pending/confirmed', () => {
    expect(canCancel('pending', '2026-12-01T12:00:00Z', now)).toBe(true);
    expect(canCancel('confirmed', '2026-12-02T09:00:00Z', now)).toBe(true);
  });
  it('blocks < 2h, past and finished statuses', () => {
    expect(canCancel('pending', '2026-12-01T11:59:00Z', now)).toBe(false);
    expect(canCancel('confirmed', '2026-11-30T09:00:00Z', now)).toBe(false);
    expect(canCancel('completed', '2026-12-05T09:00:00Z', now)).toBe(false);
    expect(canCancel('cancelled', '2026-12-05T09:00:00Z', now)).toBe(false);
  });
});

describe('phone + profile validation', () => {
  it('normalises Kenyan numbers', () => {
    for (const p of ['0712345678', '+254712345678', '254712345678', '0712 345 678']) expect(normalizeKePhone(p)).toBe('254712345678');
    expect(normalizeKePhone('0112345678')).toBe('254112345678');
    expect(normalizeKePhone('12345')).toBe(null);
    expect(normalizeKePhone('0212345678')).toBe(null);
  });
  it('profile and read bodies', () => {
    expect(profileBody.safeParse({ fullName: '  ' }).success).toBe(false);
    expect(profileBody.safeParse({ fullName: 'Amina' }).success).toBe(true);
    expect(readBody.safeParse({ all: true }).success).toBe(true);
    expect(readBody.safeParse({ ids: ['nope'] }).success).toBe(false);
  });
});
