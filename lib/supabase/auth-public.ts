import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Public-key Auth client used by server routes that must trigger Supabase's
// native confirmation-email workflow. Never use the service-role key here.
let client: SupabaseClient | null = null;

export function publicAuth(): SupabaseClient {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error('supabase_not_configured');
    client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
  }
  return client;
}
