import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const paramsSchema = z.object({ applicationId: z.string().uuid() });
const bodySchema = z.object({
  decision: z.enum(['approve','request_changes','reject']),
  reviewer_note: z.string().trim().max(2000).optional().default('')
});

export async function POST(request: Request, { params }: { params: Promise<{ applicationId: string }> }) {
  const parsedParams = paramsSchema.safeParse(await params);
  if (!parsedParams.success) return NextResponse.json({ error: 'Invalid application reference.' }, { status: 400 });
  const parsedBody = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsedBody.success) return NextResponse.json({ error: 'Choose a valid review decision and reviewer note.' }, { status: 400 });
  const { decision, reviewer_note } = parsedBody.data;
  if (['request_changes','reject'].includes(decision) && reviewer_note.length < 5) {
    return NextResponse.json({ error: 'Enter reviewer feedback of at least five characters.' }, { status: 400 });
  }

  const db = await createClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: 'Sign in with a platform administrator account.' }, { status: 401 });

  const serviceDb = admin();
  const { data: actor, error: actorError } = await serviceDb.from('profiles')
    .select('role,suspended_at,deleted_at').eq('id', user.id).maybeSingle();
  if (actorError || actor?.role !== 'admin' || actor.suspended_at || actor.deleted_at) {
    return NextResponse.json({ error: 'Active platform administrator access is required.' }, { status: 403 });
  }

  const { data, error } = await db.rpc('review_professional_application', {
    p_application_id: parsedParams.data.applicationId,
    p_decision: decision,
    p_reviewer_note: reviewer_note || null
  });
  if (error || !data) {
    const message = error?.message ?? '';
    const status = message.includes('not_awaiting_review') ? 409 : message.includes('not_found') ? 404 : 409;
    console.error('[professional-application-review] decision failed:', error?.code ?? 'unknown');
    return NextResponse.json({ error: 'The application review decision was not accepted. Refresh the queue and verify its current status.' }, { status });
  }
  return NextResponse.json({ application: data }, { headers: { 'Cache-Control': 'private, no-store' } });
}
