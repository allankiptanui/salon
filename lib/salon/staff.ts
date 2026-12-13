// Pure helpers for the staff screens (no server imports, unit tested).
export type Action = { status: 'confirmed' | 'arrived' | 'waiting' | 'in_service' | 'completed' | 'no_show' | 'cancelled'; label: string; destructive: boolean };

// These transitions mirror the database workflow. The database remains authoritative.
export function nextActions(status: string, startsAtIso: string, paymentStatus = 'unpaid', now: Date = new Date()): Action[] {
  const started = new Date(startsAtIso).getTime() <= now.getTime();
  if (status === 'pending') {
    const out: Action[] = [];
    if (paymentStatus === 'deposit_paid' || paymentStatus === 'paid') out.push({ status: 'confirmed', label: 'Confirm', destructive: false });
    out.push({ status: 'cancelled', label: 'Decline', destructive: true });
    return out;
  }
  if (status === 'confirmed') {
    const out: Action[] = [{ status: 'arrived', label: 'Mark arrived', destructive: false }];
    if (started) out.push({ status: 'no_show', label: 'No-show', destructive: true });
    out.push({ status: 'cancelled', label: 'Cancel', destructive: true });
    return out;
  }
  if (status === 'arrived') return [{ status: 'waiting', label: 'Move to waiting', destructive: false }];
  if (status === 'waiting') return [{ status: 'in_service', label: 'Start service', destructive: false }];
  if (status === 'in_service' && paymentStatus === 'paid') {
    return [{ status: 'completed', label: 'Complete service', destructive: false }];
  }
  return [];
}

// [start, end) of a Nairobi calendar day as UTC ISO strings, for database range queries.
export function dayRange(date: string): [string, string] {
  const start = new Date(`${date}T00:00:00+03:00`);
  return [start.toISOString(), new Date(start.getTime() + 24 * 3600 * 1000).toISOString()];
}

export function monthStart(date: string): string {
  return new Date(`${date.slice(0, 7)}-01T00:00:00+03:00`).toISOString();
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const hhmm = (t: string) => t.slice(0, 5);
