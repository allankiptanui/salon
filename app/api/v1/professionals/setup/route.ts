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
  if (accountError || !account) return false;

  // Progress synchronization uses the service-role client after this check.
  // Revalidate the actor's own profile state before any privileged read/write.
  const { data: actorProfile, error: actorError } = await db.from('profiles')
    .select('id').eq('id', userId).is('suspended_at', null).is('deleted_at', null).maybeSingle();
  return !actorError && !!actorProfile;
}

async function requireOwnedProfile(db: Awaited<ReturnType<typeof createClient>>, userId: string, providerAccountId: string, profileId: string) {
  if (!(await requireOwner(db, userId, providerAccountId))) return null;
  const { data, error } = await db.from('professional_profiles')
    .select('id,publication_status').eq('id', profileId)
    .eq('provider_account_id', providerAccountId).eq('user_id', userId).maybeSingle();
  return error ? null : data;
}


type ApplicationProgress = {
  id: string;
  application_status: string;
  current_section: string;
  sections: Array<{ section_key: string; section_status: string; completed_at: string | null }>;
  changed_sections?: number;
};

async function syncApplicationProgress(
  db: Awaited<ReturnType<typeof createClient>>,
  providerAccountId: string
): Promise<ApplicationProgress | null> {
  const { data, error } = await db.rpc('sync_professional_application_progress', {
    p_provider_account_id: providerAccountId
  });
  if (error) {
    const message = error.message ?? '';
    const code = message.includes('provider_access_denied')
      ? 'provider_access_denied'
      : message.includes('professional_application_provider_conflict')
        ? 'professional_application_provider_conflict'
        : message.includes('professional_application_profile_conflict')
          ? 'professional_application_profile_conflict'
          : 'professional_application_progress_unavailable';
    throw new Error(code);
  }
  return data as ApplicationProgress | null;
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

  if (body.action === 'refresh_progress') {
    const parsed = z.object({ provider_account_id: z.string().uuid() }).safeParse(body);
    if (!parsed.success) return fail(400, 'invalid_provider_account', 'The provider account is invalid.');
    try {
      const progress = await syncApplicationProgress(db, parsed.data.provider_account_id);
      return ok({ application: progress });
    } catch (error) {
      const code = error instanceof Error ? error.message : 'professional_application_progress_unavailable';
      return fail(code === 'provider_access_denied' ? 403 : 409, code, 'Application progress could not be refreshed. Refresh and try again.');
    }
  }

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
    try { await syncApplicationProgress(db, data); } catch (progressError) {
      const code = progressError instanceof Error ? progressError.message : 'professional_application_progress_unavailable';
      console.error('[professional-setup] initial application sync failed:', code);
      return fail(code === 'provider_access_denied' ? 403 : 503, code, 'Your provider account was created, but setup progress could not be initialized. Retry the progress refresh.');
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
    try { await syncApplicationProgress(db, input.provider_account_id); } catch (progressError) {
      const code = progressError instanceof Error ? progressError.message : 'professional_application_progress_unavailable';
      console.error('[professional-setup] profile progress sync failed:', code);
      return fail(code === 'provider_access_denied' ? 403 : 503, code, 'The profile was saved, but setup progress could not be refreshed. Retry the progress refresh.');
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
    try { await syncApplicationProgress(db, input.provider_account_id); } catch (progressError) {
      const code = progressError instanceof Error ? progressError.message : 'professional_application_progress_unavailable';
      console.error('[professional-setup] service progress sync failed:', code);
      return fail(code === 'provider_access_denied' ? 403 : 503, code, 'The service was saved, but setup progress could not be refreshed. Retry the progress refresh.');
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
    const { data, error } = await db.rpc('submit_professional_application', {
      p_professional_profile_id: input.professional_profile_id
    });
    if (error || !data) {
      const message = error?.message ?? '';
      const requirements: Record<string, string> = {
        professional_services_required: 'Add at least one active service before submitting.',
        professional_studio_location_required: 'Add an active studio or meeting-point location before submitting.',
        professional_mobile_service_area_required: 'Add a mobile base and at least one active service area before submitting.',
        professional_location_required: 'Add an active service location before submitting.',
        professional_availability_required: 'Set at least one active availability rule before submitting.',
        professional_verification_submission_required: 'Submit your professional verification documents before submitting the application.',
        professional_application_not_resubmittable: 'This application is not currently eligible for submission or resubmission.',
        professional_application_profile_link_mismatch: 'Your application and profile need administrator support before submission.',
        active_independent_provider_owner_required: 'Active owner access to your independent provider account could not be confirmed. Contact support before submitting.',
        professional_application_delivery_modes_out_of_sync: 'Refresh your professional setup so the application reflects the delivery methods saved on your active services, then try again.'
      };
      const code = Object.keys(requirements).find(key => message.includes(key));
      return fail(409, code ?? 'professional_application_submit_failed',
        code ? requirements[code] : 'The application was not submitted. Refresh and check its current status.');
    }
    try { await syncApplicationProgress(db, input.provider_account_id); } catch (progressError) {
      const code = progressError instanceof Error ? progressError.message : 'professional_application_progress_unavailable';
      console.error('[professional-setup] submission progress sync failed:', code);
      return fail(code === 'provider_access_denied' ? 403 : 503, code, 'The application was submitted, but setup progress could not be refreshed. Retry the progress refresh.');
    }
    return ok({ submitted: true, application: data });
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
    try { await syncApplicationProgress(db, input.provider_account_id); } catch (progressError) {
      const code = progressError instanceof Error ? progressError.message : 'professional_application_progress_unavailable';
      console.error('[professional-setup] publication progress sync failed:', code);
      return fail(code === 'provider_access_denied' ? 403 : 503, code, 'The service was published, but setup progress could not be refreshed. Retry the progress refresh.');
    }
    return ok({ published: true });
  }

  return fail(400, 'unsupported_setup_action', 'This professional setup action is not supported.');
}
