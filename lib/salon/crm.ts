// Per-customer numbers for the customer profile page. Pure + unit tested.
export type Appt = { status: string; price: number; starts_at: string };
export function customerStats(list: Appt[]) {
  const done = list.filter((a) => a.status === 'completed');
  const spend = done.reduce((t, a) => t + a.price, 0);
  const sorted = done.map((a) => a.starts_at).sort();
  return {
    visits: done.length, spend, avg: done.length ? Math.round(spend / done.length) : 0,
    cancelled: list.filter((a) => a.status === 'cancelled').length, noShows: list.filter((a) => a.status === 'no_show').length,
    first: sorted[0] ?? null, last: sorted[sorted.length - 1] ?? null
  };
}
