import { createHash } from 'node:crypto';
import { fail, ok } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { admin } from '@/lib/supabase/admin';
import { publicAuth } from '@/lib/supabase/auth-public';
import {
  PROFESSIONAL_PRIVACY_VERSION,
  PROFESSIONAL_TERMS_VERSION,
  professionalSignupSchema
} from '@/lib/salon/professional-signup';

export async function POST(request: Request) {
  const parsed = professionalSignupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return fail(400, 'invalid_professional_signup', 'Enter your legal name, a valid mobile number and email, a matching password, and accept both policies.');
  }

  const input = parsed.data;
  const emailKey = createHash('sha256').update(input.email).digest('hex');
  if (!(await rateLimit(`professional-signup:email:${emailKey}`, 5, 60 * 60_000))) {
    return fail(429, 'rate_limited', 'Too many registration attempts. Try again later.');
  }

  const clientIp = request.headers.get('x-real-ip')
    ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    ?? '';
  if (clientIp) {
    const ipKey = createHash('sha256').update(clientIp).digest('hex');
    if (!(await rateLimit(`professional-signup:ip:${ipKey}`, 20, 60 * 60_000))) {
      return fail(429, 'rate_limited', 'Too many registration attempts from this connection. Try again later.');
    }
  }

  const fullName = `${input.first_name} ${input.last_name}`.trim();
  const db = admin();
  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin;
  const next = input.delivery_mode
    ? `/provider/setup?delivery=${input.delivery_mode}`
    : '/provider/setup';
  const emailRedirectTo = `${origin}/auth/confirm-professional?next=${encodeURIComponent(next)}`;

  // Use the publishable-key Auth client so Supabase sends its native signup
  // confirmation email. The service-role client must never create a confirmed
  // professional identity or manufacture a verification session.
  const { data: created, error: createError } = await publicAuth().auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      emailRedirectTo,
      data: {
        first_name: input.first_name,
        last_name: input.last_name,
        full_name: fullName,
        phone: input.phone,
        account_type: 'independent_professional',
        professional_email_verification: 'pending',
        professional_phone_verification: 'unverified'
      }
    }
  });

  if (createError || !created.user || created.user.identities?.length === 0) {
    console.error('[professional-signup] identity creation failed:', createError?.code ?? 'unknown');
    return fail(400, 'signup_unavailable', 'We could not create this account. If you already registered, sign in or use account recovery.');
  }

  if (created.user.email_confirmed_at || created.session) {
    await db.auth.admin.deleteUser(created.user.id);
    console.error('[professional-signup] email confirmation is not enforced by Auth');
    return fail(503, 'email_verification_not_configured', 'Professional registration is paused because email confirmation is not enforced. Please try again later.');
  }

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
    await db.auth.admin.deleteUser(created.user.id);
    console.error('[professional-signup] consent record failed:', consentError.code ?? 'unknown');
    return fail(503, 'signup_unavailable', 'Registration could not be completed safely. Please try again later.');
  }

  const { data: applicationId, error: applicationError } = await db.rpc('create_professional_application', {
    p_user_id: created.user.id,
    p_delivery_modes: input.delivery_mode ? [input.delivery_mode] : []
  });

  if (applicationError || !applicationId) {
    await db.auth.admin.deleteUser(created.user.id);
    console.error('[professional-signup] application initialization failed:', applicationError?.code ?? 'unknown');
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
