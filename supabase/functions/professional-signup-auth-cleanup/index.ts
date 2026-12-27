import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { isMissingAuthUser, safeErrorCode } from '../_shared/retry-policy.ts';

type CleanupClaim = {
  id: string;
  auth_user_id: string;
  correlation_id: string;
  failure_stage: string;
  lease_token: string;
};

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

Deno.serve(async (request) => {
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('[professional-auth-cleanup] required_environment_missing');
    return json(503, { error: 'worker_unavailable' });
  }

  // Keep the platform JWT gate enabled. Only a trusted scheduler/operator with
  // the service-role bearer can invoke this privileged worker.
  const authorization = request.headers.get('authorization') ?? '';
  if (authorization !== `Bearer ${serviceRoleKey}`) {
    return json(401, { error: 'unauthorized' });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: claims, error: claimError } = await supabase.rpc(
    'claim_professional_signup_auth_cleanup',
    { p_batch_size: 10 },
  );

  if (claimError) {
    console.error('[professional-auth-cleanup] claim_failed', {
      error_code: safeErrorCode(claimError),
    });
    return json(503, { error: 'claim_failed' });
  }

  const batch = (claims ?? []) as CleanupClaim[];
  let resolved = 0;
  let retried = 0;
  let abandoned = 0;

  for (const claim of batch) {
    const context = { correlation_id: claim.correlation_id, queue_id: claim.id };

    try {
      const { data: userResult, error: lookupError } =
        await supabase.auth.admin.getUserById(claim.auth_user_id);

      if (lookupError && isMissingAuthUser(lookupError)) {
        const { error: finishError } = await supabase.rpc(
          'finish_professional_signup_auth_cleanup',
          {
            p_queue_id: claim.id,
            p_lease_token: claim.lease_token,
            p_outcome: 'resolved',
            p_error_code: null,
          },
        );
        if (finishError) throw finishError;
        resolved += 1;
        continue;
      }

      if (lookupError) throw lookupError;

      const email = userResult.user?.email;
      if (!email) {
        const { error: finishError } = await supabase.rpc(
          'finish_professional_signup_auth_cleanup',
          {
            p_queue_id: claim.id,
            p_lease_token: claim.lease_token,
            p_outcome: 'abandoned',
            p_error_code: 'auth_email_missing',
          },
        );
        if (finishError) throw finishError;
        abandoned += 1;
        console.warn('[professional-auth-cleanup] identity_held_for_review', {
          ...context,
          reason: 'auth_email_missing',
        });
        continue;
      }

      const { data: preflight, error: preflightError } = await supabase.rpc(
        'can_delete_professional_signup_auth_identity',
        {
          p_queue_id: claim.id,
          p_user_id: claim.auth_user_id,
          p_lease_token: claim.lease_token,
          p_expected_email: email,
        },
      );

      if (preflightError) throw preflightError;

      if (preflight !== 'safe_to_delete') {
        const reason = typeof preflight === 'string' ? preflight : 'preflight_invalid';
        const { error: finishError } = await supabase.rpc(
          'finish_professional_signup_auth_cleanup',
          {
            p_queue_id: claim.id,
            p_lease_token: claim.lease_token,
            p_outcome: 'abandoned',
            p_error_code: `preflight_${reason}`,
          },
        );
        if (finishError) throw finishError;
        abandoned += 1;
        console.warn('[professional-auth-cleanup] identity_held_for_review', {
          ...context,
          reason,
        });
        continue;
      }

      const { error: deleteError } = await supabase.auth.admin.deleteUser(
        claim.auth_user_id,
      );

      if (deleteError && !isMissingAuthUser(deleteError)) throw deleteError;

      const { error: finishError } = await supabase.rpc(
        'finish_professional_signup_auth_cleanup',
        {
          p_queue_id: claim.id,
          p_lease_token: claim.lease_token,
          p_outcome: 'resolved',
          p_error_code: null,
        },
      );
      if (finishError) throw finishError;

      resolved += 1;
    } catch (error) {
      const code = safeErrorCode(error);
      const { error: finishError } = await supabase.rpc(
        'finish_professional_signup_auth_cleanup',
        {
          p_queue_id: claim.id,
          p_lease_token: claim.lease_token,
          p_outcome: 'retry',
          p_error_code: code,
        },
      );

      if (finishError) {
        console.error('[professional-auth-cleanup] retry_state_update_failed', {
          ...context,
          error_code: safeErrorCode(finishError),
        });
      } else {
        retried += 1;
      }

      console.error('[professional-auth-cleanup] item_failed', {
        ...context,
        error_code: code,
      });
    }
  }

  return json(200, {
    claimed: batch.length,
    resolved,
    retried,
    abandoned,
  });
});
