import 'server-only';

import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

/**
 * Platform-owner gate for future control-plane routes.
 * Uses the request-bound authenticated client so auth.uid() is preserved by
 * the database predicate. Never replace this with the service-role client.
 */
export async function requirePlatformOwner(): Promise<void> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  if (error || typeof userId !== 'string' || !userId) {
    redirect('/login');
  }

  // Owner controls require a verified second factor for this session.
  if (data.claims.aal !== 'aal2') {
    notFound();
  }

  const { data: isOwner, error: ownerError } = await supabase.rpc('is_platform_owner');
  if (ownerError || isOwner !== true) {
    notFound();
  }
}
