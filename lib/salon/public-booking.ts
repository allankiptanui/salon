import { admin } from '@/lib/supabase/admin';

export async function getPublicSalonId(): Promise<string | null> {
  const { data, error } = await admin().from('salons')
    .select('id').eq('slug', 'lilland-salon').eq('active', true).maybeSingle();
  if (error) {
    console.error('[public-booking] salon lookup failed:', error.message);
    return null;
  }
  return data?.id ?? null;
}
