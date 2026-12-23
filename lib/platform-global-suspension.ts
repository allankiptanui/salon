import 'server-only';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { createClient } from '@/lib/supabase/server';

const bodySchema = z.object({
  userId: z.string().uuid(),
  suspended: z.boolean(),
  reason: z.string().trim().min(12).max(1000)
});

export async function patchPlatformGlobalSuspension(request: Request) {
  await requirePlatformOwner();

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({
      error: {
        code: 'invalid_request',
        message: 'Provide a valid account, suspension state and reason of at least twelve characters.'
      }
    }, { status: 400 });
  }

  const db = await createClient();
  const { data, error } = await db.rpc('platform_owner_set_global_suspension', {
    p_user_id: parsed.data.userId,
    p_suspended: parsed.data.suspended,
    p_reason: parsed.data.reason
  });

  if (error) {
    const status = error.code === '28000' ? 401
      : error.code === '42501' ? 403
      : error.code === 'P0002' ? 404
      : error.code === '22023' || error.code === '23514' ? 409
      : 500;

    return NextResponse.json({
      error: {
        code: 'global_account_control_failed',
        message: status === 403
          ? 'Platform-owner authorization is required for this operation.'
          : status === 404
            ? 'The account could not be found.'
            : status === 409
              ? 'The requested account-state transition was not accepted. Refresh the account and try again.'
              : 'Global account access could not be updated.'
      }
    }, { status });
  }

  return NextResponse.json(
    { account: data },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
