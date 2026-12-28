import { NextResponse } from 'next/server';
import { getSession, type Session } from '@/lib/session';
import { can, type Permission } from '@/lib/permissions';
import { rateLimit } from '@/lib/rate-limit';
import { DB_ERRORS } from '@/lib/salon-schemas';

// consistent envelope: { data } on success, { error: { code, message } } on failure
export const ok = <T,>(data: T, status = 200) => NextResponse.json({ data }, { status });
export const fail = (status: number, code: string, message: string) =>
  NextResponse.json({ error: { code, message } }, { status });

export async function guard(perm: Permission, opts?: { limit?: number }): Promise<{ s: Session } | { res: NextResponse }> {
  const s = await getSession();
  if (!s) return { res: fail(401, 'unauthorized', 'Please sign in.') };
  if (!can(s.role, perm)) return { res: fail(403, 'forbidden', 'You are not allowed to do that.') };
  if (!(await rateLimit(`${s.userId}:${perm}`, opts?.limit ?? 60, 60_000))) {
    return { res: fail(429, 'rate_limited', 'Too many requests. Slow down.') };
  }
  return { s };
}

// turns a Postgres exception raised by our SQL functions into a clean HTTP error
export function dbFail(error: { message?: string } | null) {
  const code = Object.keys(DB_ERRORS).find((k) => error?.message?.includes(k));
  if (code) return fail(DB_ERRORS[code].status, code, DB_ERRORS[code].message);
  console.error('[database] request failed:', error?.message ?? 'unknown database error');
  return fail(500, 'server_error', process.env.NODE_ENV === 'development'
    ? (error?.message ?? 'Unknown database error.')
    : 'Something went wrong. Please try again.');
}

// For routes any signed-in person may use (profile, notifications). Returns the session or an error response.
export async function authed(limit = 60): Promise<{ s: Session } | { res: NextResponse }> {
  const s = await getSession();
  if (!s) return { res: fail(401, 'unauthorized', 'Please sign in.') };
  if (!(await rateLimit(`${s.userId}:authed`, limit, 60_000))) return { res: fail(429, 'rate_limited', 'Too many requests.') };
  return { s };
}
