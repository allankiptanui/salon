import 'server-only';
import { admin } from '@/lib/supabase/admin';

const SALON_SLUG = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function isPublicSalonSlug(value: unknown): value is string {
  return typeof value === 'string' && SALON_SLUG.test(value);
}

/**
 * Resolve a public tenant by its public slug. For the unqualified /book route,
 * fail closed unless exactly one active salon exists; never guess a tenant.
 */
export async function getPublicSalonId(salonSlug?: string | null): Promise<string | null> {
  const db = admin();
  if (salonSlug !== undefined && salonSlug !== null) {
    if (!isPublicSalonSlug(salonSlug)) return null;
    const { data, error } = await db.from('salons')
      .select('id').eq('slug', salonSlug).eq('active', true).maybeSingle();
    if (error) {
      console.error('[public-booking] salon lookup failed:', error.code ?? 'unknown');
      return null;
    }
    return data?.id ?? null;
  }

  const { data, error } = await db.from('salons')
    .select('id').eq('active', true).limit(2);
  if (error || !data || data.length !== 1) {
    console.error('[public-booking] unqualified salon resolution failed:', error?.code ?? 'ambiguous_or_missing_active_salon');
    return null;
  }
  return data[0].id;
}

export function publicSalonSlugFromRequest(request: Request): string | null {
  return new URL(request.url).searchParams.get('salon');
}
