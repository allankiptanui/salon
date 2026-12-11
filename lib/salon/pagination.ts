export type PageFetchResult<T> = {
  data: T[] | null;
  error: unknown;
};

export type PagedRows<T> = {
  data: T[] | null;
  error: unknown | null;
  truncated: boolean;
};

/**
 * Read PostgREST results in stable, bounded pages instead of relying on a
 * large .limit() that may be silently capped by the project's max_rows.
 */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageFetchResult<T>>,
  options: { pageSize?: number; maxRows?: number } = {}
): Promise<PagedRows<T>> {
  const pageSize = Math.max(1, Math.min(1000, options.pageSize ?? 1000));
  const maxRows = Math.max(pageSize, options.maxRows ?? 10000);
  const rows: T[] = [];

  for (let from = 0; from < maxRows; from += pageSize) {
    const to = Math.min(from + pageSize - 1, maxRows - 1);
    const { data, error } = await fetchPage(from, to);
    if (error) return { data: null, error, truncated: false };

    const page = data ?? [];
    rows.push(...page);
    if (page.length < to - from + 1) return { data: rows, error: null, truncated: false };
  }

  return { data: rows, error: null, truncated: true };
}
