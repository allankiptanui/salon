// All salon times are Africa/Nairobi (UTC+3, no daylight saving). Pure helpers, no server imports.
const TZ = 'Africa/Nairobi';

export function nairobiToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-KE', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-KE', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' });
export const fmtDay = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-KE', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });

// Mirrors the database rule in set_appointment_status (UI hint only; the database is the authority).
export function canCancel(status: string, startsAtIso: string, now: Date = new Date(), hours = 2): boolean {
  if (status !== 'pending' && status !== 'confirmed') return false;
  return new Date(startsAtIso).getTime() - now.getTime() >= hours * 3600 * 1000;
}
