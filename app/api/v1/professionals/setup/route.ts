import { z } from 'zod';
import { fail, ok } from '@/lib/api';
import { createClient } from '@/lib/supabase/server';

const accountNameSchema = z.string().trim().min(2).max(120);
const profileSchema = z.object({
  provider_account_id: z.string().uuid(),
  profile_id: z.string().uuid().optional(),
  display_name: z.string().trim().min(2).max(100),
  headline: z.string().trim().max(140).nullable(),
  bio: z.string().trim().max(3000).nullable(),
  years_experience: z.number().int().min(0).max(70).nullable()
});
const serviceSchema = z.object({
  provider_account_id: z.string().uuid(),
  professional_profile_id: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(3000).nullable(),
  category: z.string().trim().min(2).max(80),
  duration_minutes: z.number().int().min(5).max(720),
  price_minor: z.number().int().min(0).max(100_000_000),
  delivery_modes: z.array(z.enum(['studio','mobile'])).min(1).max(2)
}).superRefine((value, context) => {
  if (new Set(value.delivery_modes).size !== value.delivery_modes.length) {
    context.addIssue({ code: 'custom', path: ['delivery_modes'], message: 'Choose each delivery method only once.' });
  }
});
const ownedProfileSchema = z.object({
  provider_account_id: z.string().uuid(),
  professional_profile_id: z.string().uuid()
});

async function requireOwner(db: Awaited<ReturnType<typeof createClient>>, userId: string, providerAccountId: string) {
  const { data: membership, error: membershipError } = await db.from('provider_account_memberships')
    .select('id').eq('provider_account_id', providerAccountId).eq('user_id', userId)
    .eq('role', 'owner').eq('active', true).maybeSingle();
  if (membershipError || !membership) return false;
  const { data: account, error: accountError } = await db.from('provider_accounts')
    .select('id').eq('id', providerAccountId).eq('provider_type', 'independent').eq('status', 'active').maybeSingle();
  return !accountError && !!account;
}

async function requireOwnedProfile(db: Awaited<ReturnType<typeof createClient>>, userId: string, providerAccountId: string, profileId: string) {
  if (!(await requireOwner(db, userId, providerAccountId))) return null;
  const { data, error } = await db.from('professional_profiles')
    .select('id,publication_status').eq('id', profileId)
    .eq('provider_account_id', providerAccountId).eq('user_id', userId).maybeSingle();
  return error ? null : data;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.action !== 'string') {
    return fail(400, 'invalid_setup_request', 'The setup request is invalid.');
  }

  const db = await createClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) return fail(401, 'authentication_required', 'Sign in to continue.');
  if (!user.email_confirmed_at) return fail(403, 'email_verification_required', 'Verify your email before setting up a professional account.');

  if (body.action === 'create_account') {
    const parsed = z.object({ account_name: accountNameSchema }).safeParse(body);
    if (!parsed.success) return fail(400, 'invalid_account_name', 'Enter an account name between 2 and 120 characters.');
    const { data, error } = await db.rpc('create_independent_provider_account', {
      p_account_name: parsed.data.account_name
    });
    if (error || !data) {
      console.error('[professional-setup] account creation failed:', error?.code ?? 'unknown');
      return fail(409, 'provider_account_unavailable', 'The provider account could not be created. Refresh and try again.');
    }
    return ok({ provider_account_id: data }, 201);
  }

  if (body.action === 'save_profile') {
    const parsed = profileSchema.safeParse(body);
    if (!parsed.success) return fail(400, 'invalid_professional_profile', 'Check the professional profile details and try again.');
    const input = parsed.data;
    if (!(await requireOwner(db, user.id, input.provider_account_id))) {
      return fail(403, 'provider_access_denied', 'You do not have owner access to this provider account.');
    }
    const profilePayload = {
      display_name: input.display_name,
      headline: input.headline || null,
      bio: input.bio || null,
      years_experience: input.years_experience,
      timezone: 'Africa/Nairobi'
    };
    const result = input.profile_id
      ? await db.from('professional_profiles').update(profilePayload)
          .eq('id', input.profile_id).eq('provider_account_id', input.provider_account_id)
          .eq('user_id', user.id).select('id').maybeSingle()
      : await db.from('professional_profiles').insert({
          ...profilePayload,
          provider_account_id: input.provider_account_id,
          user_id: user.id,
          created_by: user.id
        }).select('id').single();
    if (result.error || !result.data) {
      console.error('[professional-setup] profile save failed:', result.error?.code ?? 'ownership_or_conflict');
      return fail(409, 'professional_profile_save_failed', 'The profile could not be saved. Refresh and confirm your provider access.');
    }
    return ok({ profile_id: result.data.id });
  }

  if (body.action === 'add_service') {
    const parsed = serviceSchema.safeParse(body);
    if (!parsed.success) return fail(400, 'invalid_professional_service', 'Check the service name, category, duration, price and delivery methods.');
    const input = parsed.data;
    const profile = await requireOwnedProfile(db, user.id, input.provider_account_id, input.professional_profile_id);
    if (!profile) return fail(403, 'provider_access_denied', 'You do not have access to this professional profile.');
    const { data, error } = await db.from('independent_services').insert({
      provider_account_id: input.provider_account_id,
      professional_profile_id: input.professional_profile_id,
      name: input.name,
      description: input.description || null,
      category: input.category,
      duration_minutes: input.duration_minutes,
      price_minor: input.price_minor,
      currency_code: 'KES',
      created_by: user.id,
      delivery_modes: input.delivery_modes,
      publication_status: 'draft'
    }).select('id').single();
    if (error || !data) {
      console.error('[professional-setup] service insert failed:', error?.code ?? 'unknown');
      return fail(409, 'professional_service_save_failed', 'The service could not be saved. Check its details and provider configuration.');
    }
    return ok({ service_id: data.id }, 201);
  }

  if (body.action === 'submit_profile') {
    const parsed = ownedProfileSchema.safeParse(body);
    if (!parsed.success) return fail(400, 'invalid_professional_profile', 'The profile submission request is invalid.');
    const input = parsed.data;
    if (!(await requireOwnedProfile(db, user.id, input.provider_account_id, input.professional_profile_id))) {
      return fail(403, 'provider_access_denied', 'You do not have access to this professional profile.');
    }
    const { data, error } = await db.from('professional_profiles')
      .update({ publication_status: 'pending_review' })
      .eq('id', input.professional_profile_id).eq('provider_account_id', input.provider_account_id)
      .eq('user_id', user.id).in('publication_status', ['draft','rejected'])
      .select('id').maybeSingle();
    if (error || !data) return fail(409, 'professional_profile_submit_failed', 'The profile was not submitted. Refresh and check its current review status.');
    return ok({ submitted: true });
  }

  if (body.action === 'publish_service') {
    const parsed = ownedProfileSchema.extend({ service_id: z.string().uuid() }).safeParse(body);
    if (!parsed.success) return fail(400, 'invalid_professional_service', 'The service publication request is invalid.');
    const input = parsed.data;
    const profile = await requireOwnedProfile(db, user.id, input.provider_account_id, input.professional_profile_id);
    if (!profile) return fail(403, 'provider_access_denied', 'You do not have access to this professional profile.');
    if (profile.publication_status !== 'published') {
      return fail(409, 'professional_profile_not_approved', 'Your professional profile must be approved before publishing services.');
    }
    const { data, error } = await db.from('independent_services')
      .update({ publication_status: 'published' })
      .eq('id', input.service_id).eq('professional_profile_id', input.professional_profile_id)
      .eq('provider_account_id', input.provider_account_id).eq('publication_status', 'draft')
      .select('id').maybeSingle();
    if (error || !data) return fail(409, 'professional_service_publish_failed', 'The service could not be published. Check its delivery configuration and current status.');
    return ok({ published: true });
  }

  return fail(400, 'unsupported_setup_action', 'This professional setup action is not supported.');
}
