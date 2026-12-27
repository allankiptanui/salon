import { z } from 'zod';
import { fail, ok } from '@/lib/api';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';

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
};

async function syncApplicationProgress(
  db: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  providerAccountId: string
): Promise<ApplicationProgress | null> {
  if (!(await requireOwner(db, userId, providerAccountId))) {
    throw new Error('provider_access_denied');
  }

  const serviceDb = admin();
  const { data: application, error: applicationError } = await serviceDb
    .from('professional_applications')
    .select('id,user_id,provider_account_id,professional_profile_id,delivery_modes,application_status')
    .eq('user_id', userId).maybeSingle();
  if (applicationError) throw new Error('professional_application_unavailable');
  if (!application) return null;
  if (application.provider_account_id && application.provider_account_id !== providerAccountId) {
    throw new Error('professional_application_provider_conflict');
  }
  if (!application.provider_account_id) {
    const { error } = await serviceDb.from('professional_applications')
      .update({ provider_account_id: providerAccountId, updated_at: new Date().toISOString() })
      .eq('id', application.id).is('provider_account_id', null);
    if (error) throw new Error('professional_application_link_failed');
  }

  const { data: profile, error: profileError } = await serviceDb.from('professional_profiles')
    .select('id,display_name').eq('provider_account_id', providerAccountId).eq('user_id', userId).maybeSingle();
  if (profileError) throw new Error('professional_profile_progress_unavailable');

  if (profile) {
    if (application.professional_profile_id && application.professional_profile_id !== profile.id) {
      throw new Error('professional_application_profile_conflict');
    }
    if (!application.professional_profile_id) {
      const { error } = await serviceDb.from('professional_applications')
        .update({ professional_profile_id: profile.id, updated_at: new Date().toISOString() })
        .eq('id', application.id).is('professional_profile_id', null);
      if (error) throw new Error('professional_application_profile_link_failed');
    }
    const [{ error: policyError }, { error: payoutError }] = await Promise.all([
      serviceDb.from('professional_booking_policies').upsert(
        { professional_profile_id: profile.id }, { onConflict: 'professional_profile_id', ignoreDuplicates: true }
      ),
      serviceDb.from('professional_payout_readiness').upsert(
        { professional_profile_id: profile.id }, { onConflict: 'professional_profile_id', ignoreDuplicates: true }
      )
    ]);
    if (policyError || payoutError) throw new Error('professional_setup_defaults_unavailable');
  }

  const [
    { data: services, error: servicesError },
    { data: locations, error: locationsError },
    { data: serviceAreas, error: areasError },
    { data: availability, error: availabilityError },
    { data: verifications, error: verificationError },
    { data: policy, error: policyError },
    { data: payout, error: payoutError },
    { data: oldSections, error: sectionsError }
  ] = await Promise.all([
    profile ? serviceDb.from('independent_services').select('id,delivery_modes').eq('professional_profile_id', profile.id).eq('active', true) : Promise.resolve({ data: [], error: null } as any),
    serviceDb.from('provider_locations').select('id,location_type').eq('provider_account_id', providerAccountId).eq('active', true).is('salon_id', null).is('branch_id', null),
    serviceDb.from('provider_service_areas').select('id').eq('provider_account_id', providerAccountId).eq('active', true),
    profile ? serviceDb.from('professional_availability_rules').select('id').eq('professional_profile_id', profile.id).eq('active', true) : Promise.resolve({ data: [], error: null } as any),
    profile ? serviceDb.from('professional_verifications').select('id,status').eq('professional_profile_id', profile.id) : Promise.resolve({ data: [], error: null } as any),
    profile ? serviceDb.from('professional_booking_policies').select('id').eq('professional_profile_id', profile.id).maybeSingle() : Promise.resolve({ data: null, error: null } as any),
    profile ? serviceDb.from('professional_payout_readiness').select('id,readiness_status').eq('professional_profile_id', profile.id).maybeSingle() : Promise.resolve({ data: null, error: null } as any),
    serviceDb.from('professional_application_sections').select('section_key,section_status,completed_at').eq('application_id', application.id)
  ]);
  if (servicesError || locationsError || areasError || availabilityError || verificationError || policyError || payoutError || sectionsError) {
    throw new Error('professional_application_progress_unavailable');
  }

  const serviceModes = [...new Set((services ?? []).flatMap((item: any) => item.delivery_modes ?? []))];
  const modes = [...new Set([...(application.delivery_modes ?? []), ...serviceModes])];
  if (modes.length && modes.some(mode => !['studio','mobile'].includes(mode))) {
    throw new Error('professional_application_delivery_mode_invalid');
  }
  if (modes.length && modes.join('|') !== (application.delivery_modes ?? []).join('|')) {
    const { error } = await serviceDb.from('professional_applications')
      .update({ delivery_modes: modes, updated_at: new Date().toISOString() }).eq('id', application.id);
    if (error) throw new Error('professional_application_delivery_mode_save_failed');
  }

  const hasStudioLocation = (locations ?? []).some((row: any) => ['independent_studio','meeting_point'].includes(row.location_type));
  const hasMobileBase = (locations ?? []).some((row: any) => row.location_type === 'mobile_base');
  const hasMobileArea = (serviceAreas ?? []).length > 0;
  const locationReady = modes.length
    ? (!modes.includes('studio') || hasStudioLocation) && (!modes.includes('mobile') || (hasMobileBase && hasMobileArea))
    : hasStudioLocation || (hasMobileBase && hasMobileArea);
  const verificationStatuses = (verifications ?? []).map((row: any) => row.status);
  const verificationReady = verificationStatuses.some((status: string) => ['submitted','under_review','verified'].includes(status));
  const verificationNeedsAttention = !verificationReady && verificationStatuses.some((status: string) => ['rejected','expired'].includes(status));
  const payoutStatus = payout?.readiness_status ?? 'not_started';

  const calculated: Record<string, 'not_started'|'in_progress'|'completed'|'needs_attention'> = {
    professional_profile: profile?.display_name ? 'completed' : 'not_started',
    services: (services ?? []).length ? 'completed' : 'not_started',
    locations: locationReady ? 'completed' : ((locations ?? []).length || (serviceAreas ?? []).length ? 'in_progress' : 'not_started'),
    availability: (availability ?? []).length ? 'completed' : 'not_started',
    verification: verificationReady ? 'completed' : verificationNeedsAttention ? 'needs_attention' : verificationStatuses.length ? 'in_progress' : 'not_started',
    booking_policy: policy ? 'completed' : 'not_started',
    payout_readiness: ['pending','ready'].includes(payoutStatus) ? 'completed' : payoutStatus === 'blocked' ? 'needs_attention' : payout ? 'in_progress' : 'not_started'
  };

  const oldByKey = new Map((oldSections ?? []).map((row: any) => [row.section_key, row.section_status]));
  const sectionRows = Object.entries(calculated).map(([section_key, section_status]) => ({
    application_id: application.id,
    section_key,
    section_status,
    completed_at: section_status === 'completed' ? new Date().toISOString() : null,
    updated_at: new Date().toISOString()
  }));
  const { error: sectionWriteError } = await serviceDb.from('professional_application_sections')
    .upsert(sectionRows, { onConflict: 'application_id,section_key' });
  if (sectionWriteError) throw new Error('professional_application_progress_save_failed');

  const changed = Object.entries(calculated).filter(([key, status]) => oldByKey.get(key) !== status);
  if (changed.length) {
    const { error } = await serviceDb.from('professional_application_events').insert(changed.map(([key, status]) => ({
      application_id: application.id,
      actor_user_id: userId,
      event_type: 'section_progress_updated',
      event_data: { section_key: key, section_status: status }
    })));
    if (error) console.error('[professional-setup] progress event insert failed:', error.code ?? 'unknown');
  }

  const sectionOrder = ['professional_profile','services','locations','availability','verification','booking_policy','payout_readiness'];
  const nextSection = sectionOrder.find(key => calculated[key] !== 'completed') ?? 'review';
  const { error: appUpdateError } = await serviceDb.from('professional_applications')
    .update({ current_section: nextSection, updated_at: new Date().toISOString() })
    .eq('id', application.id);
  if (appUpdateError) throw new Error('professional_application_progress_cursor_failed');

  return {
    id: application.id,
    application_status: application.application_status,
    current_section: nextSection,
    sections: sectionRows.map(({ section_key, section_status, completed_at }) => ({ section_key, section_status, completed_at }))
  };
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
      const progress = await syncApplicationProgress(db, user.id, parsed.data.provider_account_id);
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
    try { await syncApplicationProgress(db, user.id, data); } catch (progressError) { console.error('[professional-setup] initial application sync failed:', progressError instanceof Error ? progressError.message : 'unknown'); }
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
    try { await syncApplicationProgress(db, user.id, input.provider_account_id); } catch (progressError) { console.error('[professional-setup] profile progress sync failed:', progressError instanceof Error ? progressError.message : 'unknown'); }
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
    try { await syncApplicationProgress(db, user.id, input.provider_account_id); } catch (progressError) { console.error('[professional-setup] service progress sync failed:', progressError instanceof Error ? progressError.message : 'unknown'); }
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
    try { await syncApplicationProgress(db, user.id, input.provider_account_id); } catch (progressError) { console.error('[professional-setup] submission progress sync failed:', progressError instanceof Error ? progressError.message : 'unknown'); }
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
    try { await syncApplicationProgress(db, user.id, input.provider_account_id); } catch (progressError) { console.error('[professional-setup] publication progress sync failed:', progressError instanceof Error ? progressError.message : 'unknown'); }
    return ok({ published: true });
  }

  return fail(400, 'unsupported_setup_action', 'This professional setup action is not supported.');
}
