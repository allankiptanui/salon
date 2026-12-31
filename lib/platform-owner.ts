import 'server-only';

import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';

// The database predicate is executable only by service_role; pass only a user ID taken from verified claims.
export async function isPlatformOwner(userId: string): Promise<boolean> {
  const { data: isOwner, error } = await admin().rpc('is_platform_owner', { p_user_id: userId });
  if (error) console.error('[platform-owner] owner lookup failed:', error.message);
  return !error && !(isOwner !== true);
}

/**
 * Platform-owner gate for future control-plane routes.
 * Verifies the request-bound Auth claims, then calls a service-role-only
 * database predicate from this server-only module with the verified subject.
 */
export async function requirePlatformOwner(): Promise<{ userId: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const userId = claims?.sub;

  if (error || typeof userId !== 'string' || !userId) {
    redirect('/login?next=/platform-owner');
  }

  // The server-only client checks the registry for the user ID from verified request claims.
  const { data: isOwner, error: ownerError } = await admin().rpc('is_platform_owner', {
    p_user_id: userId
  });
  if (ownerError || isOwner !== true) {
    notFound();
  }

  // Owner controls require a verified second factor. Send the owner to complete it.
  if (claims?.aal !== 'aal2') {
    redirect('/login?next=/platform-owner');
  }

  return { userId };
}
