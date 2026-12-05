export type Metrics = {
  today: number; pending: number;
  month: { bookings: number; completed: number; revenue: number; no_shows: number; cancelled: number };
  prev_month: { completed: number; revenue: number };
  customers: { total: number; new_month: number; active_90d: number; with_completed: number; repeat: number };
  daily: { day: string; bookings: number; revenue: number }[];
  staff: { id: string; name: string | null; active: boolean; completed: number; revenue: number; no_shows: number }[];
};

export const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

export function change(cur: number, prev: number): { text: string; up: boolean | null } {
  if (prev === 0) return cur === 0 ? { text: 'no change', up: null } : { text: 'new', up: true };
  const d = Math.round(((cur - prev) / prev) * 100);
  return { text: `${d > 0 ? '+' : ''}${d}%`, up: d === 0 ? null : d > 0 };
}

export function derive(m: Metrics) {
  return {
    noShowRate: pct(m.month.no_shows, m.month.completed + m.month.no_shows),
    retention: pct(m.customers.repeat, m.customers.with_completed),
    avgTicket: m.month.completed > 0 ? Math.round(m.month.revenue / m.month.completed) : 0
  };
}
