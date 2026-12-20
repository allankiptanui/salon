import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261220120600_mpesa_callback_inbox_payload_integrity_v1.sql',
  'utf8'
);
const route = readFileSync('app/api/v1/payments/mpesa/callback/route.ts', 'utf8');

describe('M-Pesa callback inbox payload integrity', () => {
  it('preserves the first payload and locks the existing inbox row', () => {
    expect(migration).toContain('on conflict(checkout_request_id,merchant_request_id) do nothing');
    expect(migration).toContain('for update');
    expect(migration).toContain('v_existing.payload is distinct from p_payload');
    expect(migration).toContain("last_error='duplicate_callback_payload_mismatch'");
    expect(migration).not.toContain('set payload=excluded.payload');
  });

  it('signals mismatched duplicates and keeps the legacy wrapper safe', () => {
    expect(migration).toContain('return false');
    expect(migration).toContain('public.store_mpesa_callback_for_later_v2(');
    expect(migration).toContain('revoke all on function public.store_mpesa_callback_for_later_v2(text,text,jsonb)');
    expect(migration).toContain('to service_role');
  });

  it('does not replay a mismatched duplicate callback', () => {
    const mismatchBranch = route.indexOf('if (stored === true)');
    const replay = route.indexOf("rpc('replay_pending_mpesa_callback'");
    const mismatchLog = route.indexOf('mpesa_callback_duplicate_payload_mismatch');
    expect(route).toContain("rpc('store_mpesa_callback_for_later_v2'");
    expect(mismatchBranch).toBeGreaterThanOrEqual(0);
    expect(replay).toBeGreaterThan(mismatchBranch);
    expect(mismatchLog).toBeGreaterThan(replay);
    expect(route).toContain('timingSafeEqual');
  });
});
