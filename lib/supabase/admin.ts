import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// SERVER ONLY (bypasses Row Level Security). Keep this module out of client bundles.
// Every call site must perform explicit authorization and tenant/record scoping.
type Admin = SupabaseClient<any, any, any>;
let client: Admin | null = null;

export function admin(): Admin {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('supabase_not_configured');
    client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false }
    }) as unknown as Admin;
  }
  return client;
}
