// Calendar maths on plain YYYY-MM-DD strings (no timezone surprises). Weeks start on Monday. Pure + unit tested.
import { addDays } from './dates';

export const DOW_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Monday of the week containing `date`. */
export function weekStart(date: string): string {
  const dow = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;   // Mon=0 .. Sun=6
  return addDays(date, -dow);
}
export const weekDays = (date: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(weekStart(date), i));

export const monthOf = (date: string) => date.slice(0, 7);
export function shiftMonth(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
export const monthLabel = (ym: string) =>
  new Date(`${ym}-01T12:00:00Z`).toLocaleDateString('en-KE', { timeZone: 'UTC', month: 'long', year: 'numeric' });

export type Cell = { date: string; inMonth: boolean };
/** Full weeks (Mon..Sun) covering the month: 28 to 42 cells. */
export function monthGrid(ym: string): Cell[] {
  const first = `${ym}-01`;
  const next = `${shiftMonth(ym, 1)}-01`;
  const start = weekStart(first);
  const cells: Cell[] = [];
  for (let d = start; d < next || cells.length % 7 !== 0; d = addDays(d, 1)) cells.push({ date: d, inMonth: monthOf(d) === ym });
  return cells;
}

/** Nairobi is UTC+3 all year. */
export const nairobiHour = (iso: string) => (new Date(iso).getUTCHours() + 3) % 24;

export type SlotGroup = { label: 'Morning' | 'Afternoon' | 'Evening'; slots: string[] };
export function groupSlots(slots: string[]): SlotGroup[] {
  const g: SlotGroup[] = [{ label: 'Morning', slots: [] }, { label: 'Afternoon', slots: [] }, { label: 'Evening', slots: [] }];
  for (const s of slots) { const h = nairobiHour(s); g[h < 12 ? 0 : h < 17 ? 1 : 2].slots.push(s); }
  return g.filter((x) => x.slots.length);
}

// ---- calendar page helpers (day / week / month) ----
export type View = 'day' | 'week' | 'month';
export const isView = (v: unknown): v is View => v === 'day' || v === 'week' || v === 'month';

/** First day (inclusive) and last day (inclusive) shown for a view. */
export function viewRange(view: View, date: string): [string, string] {
  if (view === 'day') return [date, date];
  if (view === 'week') { const s = weekStart(date); return [s, addDays(s, 6)]; }
  const g = monthGrid(monthOf(date));
  return [g[0].date, g[g.length - 1].date];
}
/** Move forward/back by one step of the view. Month steps land on the 1st-or-same-day inside the new month. */
export function stepDate(view: View, date: string, n: number): string {
  if (view === 'day') return addDays(date, n);
  if (view === 'week') return addDays(date, 7 * n);
  const ym = shiftMonth(monthOf(date), n);
  return `${ym}-01`;
}
export function viewTitle(view: View, date: string): string {
  const f = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-KE', { timeZone: 'UTC', ...o });
  if (view === 'day') return f(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (view === 'month') return monthLabel(monthOf(date));
  const [a, b] = viewRange('week', date);
  return `${f(a, { day: 'numeric', month: 'short' })} to ${f(b, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
/** Group items by their Nairobi calendar day, each day sorted by start time. */
export function groupByDay<T extends { starts_at: string }>(items: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of [...items].sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
    const day = new Date(new Date(it.starts_at).getTime() + 3 * 3600_000).toISOString().slice(0, 10);   // Nairobi = UTC+3
    (m.get(day) ?? m.set(day, []).get(day)!).push(it);
  }
  return m;
}
