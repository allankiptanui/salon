import { createHash } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';

// Uses the existing atomic PostgreSQL limiter. Fail closed when the shared
// limiter is unavailable so a database outage cannot silently disable abuse controls.
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  if (!key || !Number.isFinite(limit) || !Number.isFinite(windowMs)) return false;

  const windowSeconds = Math.ceil(windowMs / 1000);
  if (limit < 1 || limit > 10_000 || windowSeconds < 1 || windowSeconds > 86_400) return false;

  const keyHash = createHash('sha256').update(key).digest('hex');
  try {
    const { data, error } = await admin().rpc('consume_rate_limit', {
      p_key: keyHash,
      p_limit: Math.floor(limit),
      p_window_seconds: windowSeconds
    });

    if (error || typeof data !== 'boolean') {
      const code = error?.code && /^[a-zA-Z0-9_.:-]{1,80}$/.test(error.code)
        ? error.code
        : 'unclassified';
      console.error('[rate-limit] shared limiter unavailable', { error_code: code });
      return false;
    }

    return data;
  } catch {
    console.error('[rate-limit] shared limiter unavailable', { error_code: 'unclassified' });
    return false;
  }
}
