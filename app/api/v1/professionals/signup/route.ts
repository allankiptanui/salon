import { createHash, randomUUID } from 'node:crypto';
import { fail, ok } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { admin } from '@/lib/supabase/admin';
import { trustedClientIp } from '@/lib/request-identity';
import {
  PROFESSIONAL_PRIVACY_VERSION,
  PROFESSIONAL_TERMS_VERSION,
  professionalSignupSchema
} from '@/lib/salon/professional-signup';

type CleanupStage =
  | 'email_verification_configuration'
  | 'consent_persistence'
  | 'application_initialization';

function safeErrorCode(error: { code?: string | null } | null | undefined): string {
  const code = error?.code ?? 'unknown';
  return /^[a-zA-Z0-9_.:-]{1,80}$/.test(code) ? code : 'unclassified';
}

async function rollbackCreatedIdentity(
  db: ReturnType<typeof admin>,
  userId: string,
  stage: CleanupStage,
  correlationId: string
): Promise<void> {
  let deleteCode: string | null = null;
  try {
    const { error: deleteError } = await db.auth.admin.deleteUser(userId);
    if (deleteError) deleteCode = safeErrorCode(deleteError);
  } catch {
    deleteCode = 'unclassified';
  }
  if (!deleteCode) return;

  let queueCode: string | null = null;
  try {
    const { error: queueError } = await db
      .from('professional_signup_auth_cleanup_queue')
      .upsert({
        auth_user_id: userId,
        correlation_id: correlationId,
        failure_stage: stage,
        cleanup_error_code: deleteCode,
        status: 'pending',
        next_attempt_at: new Date().toISOString(),
        resolved_at: null
      }, { onConflict: 'auth_user_id' });
    if (queueError) queueCode = safeErrorCode(queueError);
  } catch {
    queueCode = 'unclassified';
  }

  if (queueCode) {
    console.error('[professional-signup] rollback reconciliation enqueue failed', {
      correlation_id: correlationId,
      stage,
      delete_error_code: deleteCode,
      queue_error_code: queueCode
    });
    return;
  }

  console.error('[professional-signup] Auth rollback requires reconciliation', {
    correlation_id: correlationId,
    stage,
    delete_error_code: deleteCode
  });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (rawBody.length > 8192) return fail(413, 'signup_request_too_large', 'The registration request is too large.');
  let body: unknown = null;
  try { body = JSON.parse(rawBody); } catch { return fail(400, 'invalid_professional_signup', 'The registration request is invalid.'); }
  const parsed = professionalSignupSchema.safeParse(body);
  if (!parsed.success) {
    return fail(400, 'invalid_professional_signup', 'Enter your legal name, a valid mobile number and email, a matching password, and accept both policies.');
  }

  const input = parsed.data;
  const emailKey = createHash('sha256').update(input.email).digest('hex');
  if (!(await rateLimit(`professional-signup:email:${emailKey}`, 5, 60 * 60_000))) {
    return fail(429, 'rate_limited', 'Too many registration attempts. Try again later.');
  }

  const clientIp = trustedClientIp(request.headers);
  if (!clientIp) {
    return fail(503, 'request_identity_unavailable', 'Registration is temporarily unavailable. Please try again later.');
  }
  const ipKey = createHash('sha256').update(clientIp).digest('hex');
  if (!(await rateLimit(`professional-signup:ip:${ipKey}`, 20, 60 * 60_000))) {
    return fail(429, 'rate_limited', 'Too many registration attempts from this connection. Try again later.');
  }

  const fullName = `${input.first_name} ${input.last_name}`.trim();
  const db = admin();
  const { data: created, error: createError } = await db.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: false,
    user_metadata: {
      first_name: input.first_name,
      last_name: input.last_name,
      full_name: fullName,
      phone: input.phone,
      account_type: 'independent_professional',
      professional_email_verification: 'pending',
      professional_phone_verification: 'unverified'
    }
  });

  if (createError || !created.user) {
    console.error('[professional-signup] identity creation failed:', safeErrorCode(createError));
    return fail(400, 'signup_unavailable', 'We could not create this account. If you already registered, sign in or use account recovery.');
  }

  if (created.user.email_confirmed_at) {
    await rollbackCreatedIdentity(db, created.user.id, 'email_verification_configuration', randomUUID());
    return fail(503, 'email_verification_not_configured', 'Professional registration is paused because email verification could not be guaranteed. Please try again later.');
  }

  const correlationId = randomUUID();
  const ipHash = clientIp ? createHash('sha256').update(clientIp).digest('hex') : null;
  const { error: consentError } = await db.from('professional_signup_consents').insert({
    user_id: created.user.id,
    terms_version: PROFESSIONAL_TERMS_VERSION,
    privacy_version: PROFESSIONAL_PRIVACY_VERSION,
    accepted_at: new Date().toISOString(),
    acceptance_method: 'professional_signup',
    ip_hash: ipHash
  });

  if (consentError) {
    await rollbackCreatedIdentity(db, created.user.id, 'consent_persistence', correlationId);
    console.error('[professional-signup] consent record failed', {
      correlation_id: correlationId,
      error_code: safeErrorCode(consentError)
    });
    return fail(503, 'signup_unavailable', 'Registration could not be completed safely. Please try again later.');
  }

  const { data: applicationId, error: applicationError } = await db.rpc('create_professional_application', {
    p_user_id: created.user.id,
    p_delivery_modes: input.delivery_mode ? [input.delivery_mode] : []
  });

  if (applicationError || !applicationId) {
    await rollbackCreatedIdentity(db, created.user.id, 'application_initialization', correlationId);
    console.error('[professional-signup] application initialization failed', {
      correlation_id: correlationId,
      error_code: safeErrorCode(applicationError)
    });
    return fail(503, 'signup_unavailable', 'Your account could not be initialized safely. Please try again later.');
  }

  return ok({
    created: true,
    application_id: applicationId,
    application_status: 'draft',
    email_verification: 'pending',
    phone_verification: 'not_started',
    next_step: 'email_verification'
  }, 201);
}
