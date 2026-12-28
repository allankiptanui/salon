import { describe, expect, it } from 'vitest';
import { waitlistOfferPreferenceError } from '@/lib/salon/waitlist';

describe('waitlist offer preferences', () => {
  it('matches the requested date using the Nairobi calendar day', () => {
    expect(waitlistOfferPreferenceError('2026-12-09', 'any', '2026-12-08T21:30:00.000Z')).toBeNull();
    expect(waitlistOfferPreferenceError('2026-12-08', 'any', '2026-12-08T21:30:00.000Z')).toBe('date_preference_mismatch');
  });

  it('enforces morning, afternoon and evening windows in Nairobi time', () => {
    expect(waitlistOfferPreferenceError(null, 'morning', '2026-12-08T06:00:00.000Z')).toBeNull();
    expect(waitlistOfferPreferenceError(null, 'morning', '2026-12-08T09:00:00.000Z')).toBe('time_preference_mismatch');
    expect(waitlistOfferPreferenceError(null, 'afternoon', '2026-12-08T10:00:00.000Z')).toBeNull();
    expect(waitlistOfferPreferenceError(null, 'evening', '2026-12-08T15:00:00.000Z')).toBeNull();
    expect(waitlistOfferPreferenceError(null, 'any', '2026-12-08T23:00:00.000Z')).toBeNull();
  });
});
