import 'server-only';

import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export type PlatformCapability = 'marketplace_moderator' | 'catalogue_editor';

export async function requirePlatformCapability(capability: PlatformCapability): Promise<{ userId: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const userId = claims?.sub;

  if (error || typeof userId !== 'string' || !userId) {
    redirect('/login');
  }

  if (claims?.aal !== 'aal2') {
    notFound();
  }

  const { data: allowed, error: capabilityError } = await supabase.rpc('has_platform_capability', {
    p_capability: capability
  });

  if (capabilityError || allowed !== true) {
    notFound();
  }

  return { userId };
}
