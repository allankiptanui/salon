export type WaitlistTimePreference = 'morning' | 'afternoon' | 'evening' | 'any';

export function waitlistOfferPreferenceError(
  desiredDate: string | null,
  timePreference: WaitlistTimePreference,
  startsAt: string,
): 'date_preference_mismatch' | 'time_preference_mismatch' | null {
  const start = new Date(startsAt);
  if (!Number.isFinite(start.getTime())) return 'date_preference_mismatch';
  const localDate = start.toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
  const localHour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi', hour: '2-digit', hourCycle: 'h23',
  }).format(start));

  if (desiredDate && localDate !== desiredDate) return 'date_preference_mismatch';
  if (timePreference === 'morning' && (localHour < 6 || localHour >= 12)) return 'time_preference_mismatch';
  if (timePreference === 'afternoon' && (localHour < 12 || localHour >= 17)) return 'time_preference_mismatch';
  if (timePreference === 'evening' && (localHour < 17 || localHour >= 22)) return 'time_preference_mismatch';
  return null;
}
