import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { authed, fail, ok, dbFail } from '@/lib/api';

const preferencesSchema = z.object({
  theme: z.enum(['system', 'forest', 'light', 'dark']),
  density: z.enum(['comfortable', 'compact']),
  textSize: z.enum(['default', 'large', 'larger']),
  contrast: z.enum(['normal', 'high']),
  reducedMotion: z.boolean(),
  underlineLinks: z.boolean()
}).strict();

export async function GET() {
  const g = await authed();
  if ('res' in g) return g.res;
  const { data, error } = await admin().from('user_workspace_preferences')
    .select('preferences,updated_at')
    .eq('salon_id', g.s.salonId).eq('user_id', g.s.userId).maybeSingle();
  if (error) return dbFail(error);
  return ok({ preferences: data?.preferences ?? null, updatedAt: data?.updated_at ?? null });
}

export async function PUT(req: Request) {
  const g = await authed(30);
  if ('res' in g) return g.res;
  const parsed = z.object({ preferences: preferencesSchema }).strict()
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_preferences', 'One or more preferences are invalid.');
  const updatedAt = new Date().toISOString();
  const { error } = await admin().from('user_workspace_preferences').upsert({
    salon_id: g.s.salonId, user_id: g.s.userId,
    preferences: parsed.data.preferences, updated_at: updatedAt
  }, { onConflict: 'salon_id,user_id' });
  if (error) return dbFail(error);
  return ok({ preferences: parsed.data.preferences, updatedAt });
}
