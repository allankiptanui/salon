import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';

const PLATFORM_OWNER_AUTH_USER_ID = 'b147c208-9f55-4275-a97e-bf2873429b69';
const OWNER_TOTP_FRIENDLY_NAME = 'Lilland platform owner';

export async function POST(request: Request) {
  // This endpoint is intentionally same-origin and accepts no caller-supplied
  // user or factor identifiers. The target is fixed to the platform-owner
  // Auth principal and is independently checked against the DB owner registry.
  const origin = request.headers.get('origin');
  try {
    if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
      return NextResponse.json({ error: { code: 'origin_not_allowed' } }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: { code: 'origin_not_allowed' } }, { status: 403 });
  }

  const sessionClient = await createClient();
  const { data: claimsData, error: claimsError } = await sessionClient.auth.getClaims();
  const claims = claimsData?.claims;
  const userId = claims?.sub;

  if (claimsError || typeof userId !== 'string') {
    return NextResponse.json({ error: { code: 'unauthenticated' } }, { status: 401 });
  }
  if (userId !== PLATFORM_OWNER_AUTH_USER_ID) {
    return NextResponse.json({ error: { code: 'forbidden' } }, { status: 403 });
  }
  if (claims?.aal !== 'aal1') {
    return NextResponse.json({ error: { code: 'fresh_primary_auth_required' } }, { status: 409 });
  }

  const service = admin();
  const { data: isOwner, error: ownerError } = await service.rpc('is_platform_owner', {
    p_user_id: userId
  });
  if (ownerError || isOwner !== true) {
    return NextResponse.json({ error: { code: 'forbidden' } }, { status: 403 });
  }

  const { data: factorData, error: listError } = await service.auth.admin.mfa.listFactors({ userId });
  if (listError || !factorData?.factors) {
    return NextResponse.json({ error: { code: 'factor_lookup_failed' } }, { status: 502 });
  }

  const factors = factorData.factors;
  if (factors.some((factor) => factor.factor_type === 'totp' && factor.status === 'verified')) {
    return NextResponse.json({ error: { code: 'verified_factor_exists' } }, { status: 409 });
  }

  const pending = factors.filter((factor) =>
    factor.factor_type === 'totp' &&
    factor.status === 'unverified' &&
    factor.friendly_name === OWNER_TOTP_FRIENDLY_NAME
  );

  if (pending.length > 1) {
    return NextResponse.json({ error: { code: 'ambiguous_pending_factor' } }, { status: 409 });
  }

  if (pending.length === 1) {
    const { error: deleteError } = await service.auth.admin.mfa.deleteFactor({
      userId,
      id: pending[0].id
    });
    if (deleteError) {
      return NextResponse.json({ error: { code: 'pending_factor_cleanup_failed' } }, { status: 502 });
    }
  }

  return NextResponse.json(
    { recovered: pending.length === 1 },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
