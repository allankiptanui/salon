// Pure helpers for the staff screens (no server imports, unit tested).
export type Action = { status: 'confirmed' | 'completed' | 'no_show' | 'cancelled'; label: string; destructive: boolean };

// Which buttons a stylist sees for an appointment. Mirrors the database rules (the database is the authority).
export function nextActions(status: string, startsAtIso: string, now: Date = new Date()): Action[] {
  const started = new Date(startsAtIso).getTime() <= now.getTime();
  if (status === 'pending') {
    return [{ status: 'confirmed', label: 'Confirm', destructive: false }, { status: 'cancelled', label: 'Decline', destructive: true }];
  }
  if (status === 'confirmed') {
    const out: Action[] = [];
    if (started) {
      out.push({ status: 'completed', label: 'Complete', destructive: false });
      out.push({ status: 'no_show', label: 'No-show', destructive: true });
    }
    out.push({ status: 'cancelled', label: 'Cancel', destructive: true });
    return out;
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
