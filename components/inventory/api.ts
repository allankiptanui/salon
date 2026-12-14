'use client';
// Tiny fetch helper for the inventory API. Errors always come back as a user-facing message.
export type ApiResult<T = any> = { ok: true; status: number; data: T } | { ok: false; status: number; message: string; code?: string };
export async function inventoryApi<T = any>(method: 'POST' | 'PATCH' | 'DELETE', url: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, status: r.status, data: j.data as T };
    return { ok: false, status: r.status, message: j.error?.message ?? 'Something went wrong. Please try again.', code: j.error?.code };
  } catch {
    return { ok: false, status: 0, message: 'Could not reach the server. Check your connection and try again.' };
  }
}
/** One key per logical operation: reused on retry (so a double click or network retry is safe), cleared after success. */
export function newIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
