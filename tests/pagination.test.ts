import { describe, expect, it } from 'vitest';
import { fetchAllPages } from '@/lib/salon/pagination';

describe('fetchAllPages', () => {
  it('collects all pages until the final short page', async () => {
    const rows = Array.from({ length: 7 }, (_, id) => ({ id }));
    const result = await fetchAllPages(async (from, to) => ({
      data: rows.slice(from, to + 1),
      error: null
    }), { pageSize: 3, maxRows: 12 });
    expect(result.data).toEqual(rows);
    expect(result.error).toBeNull();
    expect(result.truncated).toBe(false);
  });

  it('surfaces query errors without returning partial rows as complete', async () => {
    const result = await fetchAllPages(async () => ({
      data: null,
      error: new Error('query failed')
    }), { pageSize: 2, maxRows: 4 });
    expect(result.data).toBeNull();
    expect(result.error).toBeInstanceOf(Error);
  });

  it('marks results truncated when the configured maximum is reached', async () => {
    const result = await fetchAllPages(async (from, to) => ({
      data: Array.from({ length: to - from + 1 }, (_, index) => from + index),
      error: null
    }), { pageSize: 2, maxRows: 4 });
    expect(result.data).toEqual([0, 1, 2, 3]);
    expect(result.truncated).toBe(true);
  });
});
