import 'server-only';

import { z } from 'zod';
import { rateLimit } from '@/lib/rate-limit';
import type { createClient } from '@/lib/supabase/server';

type Database = Awaited<ReturnType<typeof createClient>>;
type Operation = 'discovery' | 'availability' | 'reputations' | 'professional-profile' | 'professional-metadata';

const uuid = z.string().uuid();
const discoverySchema = z.object({
  p_query: z.string().trim().max(120).nullable(),
  p_category: z.string().trim().max(80).nullable(),
  p_latitude: z.number().finite().min(-90).max(90).nullable(),
  p_longitude: z.number().finite().min(-180).max(180).nullable(),
  p_radius_meters: z.number().int().min(5_000).max(100_000),
  p_min_price_minor: z.number().int().min(0).max(2_000_000_000).nullable(),
  p_max_price_minor: z.number().int().min(0).max(2_000_000_000).nullable(),
  p_delivery_mode: z.enum(['studio', 'mobile']).nullable(),
  p_sort_by: z.enum(['recommended', 'price_asc', 'price_desc', 'experience']),
  p_limit: z.literal(30),
  p_offset: z.number().int().min(0).max(10_000)
}).refine(v => (v.p_latitude === null) === (v.p_longitude === null), {
  message: 'latitude_longitude_pair_required'
}).refine(v => v.p_min_price_minor === null || v.p_max_price_minor === null ||
  v.p_min_price_minor <= v.p_max_price_minor, { message: 'invalid_price_range' });

const availabilitySchema = z.object({
  p_date: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/).refine(value => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }),
  p_service_ids: z.array(uuid).min(1).max(30)
});
const reputationsSchema = z.object({
  p_professional_profile_ids: z.array(uuid).min(1).max(100)
});
const professionalSchema = z.object({ p_professional_profile_id: uuid });

export type MarketplaceReadResult =
  | { ok: true; data: unknown }
  | { ok: false; status: 400 | 429 | 503; error: string };

const RPC_ALLOWLIST = {
  discovery: 'search_independent_marketplace_discovery',
  availability: 'preview_independent_marketplace_service_slots',
  reputations: 'get_independent_professional_reputations',
  profile: 'get_independent_professional_public_profile',
  bookingOptions: 'get_independent_professional_booking_options',
  reputation: 'get_independent_professional_reputation'
} as const;

// Prefer hosting-provider headers set at ingress. x-forwarded-for is a fallback
// for Render-style deployments; only the first address is used as the client key.
export function marketplaceClientKey(headers: Headers): string | null {
  const trusted = headers.get('x-vercel-forwarded-for') || headers.get('x-real-ip');
  const forwarded = trusted || headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (!forwarded || forwarded.length > 128 || /[^0-9a-fA-F:., ]/.test(forwarded)) return null;
  return forwarded.trim() || null;
}

async function consume(key: string | null, operation: Operation): Promise<MarketplaceReadResult | null> {
  if (!key) return { ok: false, status: 503, error: 'request_identity_unavailable' };
  const allowed = await rateLimit(`${key}:marketplace:public-read:${operation}`, 60, 60_000);
  return allowed ? null : { ok: false, status: 429, error: 'rate_limit_exceeded' };
}

async function rpc(db: Database, name: string, args: Record<string, unknown>): Promise<MarketplaceReadResult> {
  try {
    const { data, error } = await db.rpc(name, args);
    if (error) {
      const code = error.code && /^[A-Za-z0-9_.:-]{1,80}$/.test(error.code) ? error.code : 'rpc_failed';
      console.error('[marketplace-public-read] RPC failed', { rpc: name, code });
      return { ok: false, status: 503, error: 'marketplace_read_unavailable' };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, status: 503, error: 'marketplace_read_unavailable' };
  }
}

/** All anonymous Marketplace reads pass through this fixed, validated RPC allowlist. */
export async function readMarketplacePublic(
  db: Database,
  operation: Operation,
  input: unknown,
  clientKey: string | null
): Promise<MarketplaceReadResult> {
  const limited = await consume(clientKey, operation);
  if (limited) return limited;

  if (operation === 'discovery') {
    const parsed = discoverySchema.safeParse(input);
    if (!parsed.success) return { ok: false, status: 400, error: 'invalid_discovery_request' };
    return rpc(db, RPC_ALLOWLIST.discovery, parsed.data);
  }

  if (operation === 'availability') {
    const parsed = availabilitySchema.safeParse(input);
    if (!parsed.success) return { ok: false, status: 400, error: 'invalid_availability_request' };
    return rpc(db, RPC_ALLOWLIST.availability, parsed.data);
  }

  if (operation === 'reputations') {
    const parsed = reputationsSchema.safeParse(input);
    if (!parsed.success) return { ok: false, status: 400, error: 'invalid_reputation_request' };
    return rpc(db, RPC_ALLOWLIST.reputations, parsed.data);
  }

  const parsed = professionalSchema.safeParse(input);
  if (!parsed.success) return { ok: false, status: 400, error: 'invalid_professional_id' };
  const id = parsed.data.p_professional_profile_id;

  if (operation === 'professional-metadata') {
    return rpc(db, RPC_ALLOWLIST.profile, { p_professional_profile_id: id });
  }

  const [profile, options, reputation] = await Promise.all([
    rpc(db, RPC_ALLOWLIST.profile, { p_professional_profile_id: id }),
    rpc(db, RPC_ALLOWLIST.bookingOptions, { p_professional_profile_id: id }),
    rpc(db, RPC_ALLOWLIST.reputation, { p_professional_profile_id: id })
  ]);
  if (!profile.ok || !options.ok || !reputation.ok) {
    return { ok: false, status: 503, error: 'professional_profile_unavailable' };
  }
  return { ok: true, data: { profile: profile.data, options: options.data, reputation: reputation.data } };
}
