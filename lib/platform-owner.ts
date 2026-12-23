import 'server-only';

import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';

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
    redirect('/login');
  }

  // Owner controls require a verified second factor for this session.
  if (claims?.aal !== 'aal2') {
    notFound();
  }

  // The database predicate is executable only by service_role. This client is
  // server-only; the user ID above comes from verified request claims.
  const { data: isOwner, error: ownerError } = await admin().rpc('is_platform_owner', {
    p_user_id: userId
  });
  if (ownerError || isOwner !== true) {
    notFound();
  }

  return { userId };
}
