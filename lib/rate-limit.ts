import 'server-only';
import { admin } from '@/lib/supabase/admin';

// Shared fixed-window limiter. PostgreSQL performs an atomic upsert so limits
// are consistent across Vercel instances. Apply migration 0009 before enabling.
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(windowMs) || windowMs < 1000) {
    throw new Error('invalid_rate_limit_configuration');
  }
  const { data, error } = await admin().rpc('consume_rate_limit', {
    p_key: key,
    p_limit: limit,
    p_window_seconds: Math.ceil(windowMs / 1000)
  });
  if (error) {
    // Fail closed: if the shared limiter is unavailable, do not silently fall
    // back to per-instance limits and claim global abuse protection.
    console.error('[rate-limit] shared limiter unavailable:', error.message);
    return false;
  }
  return data === true;
}
