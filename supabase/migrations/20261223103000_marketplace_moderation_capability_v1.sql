-- Replace Marketplace moderation authorization with explicit platform capability.
-- This migration preserves the live workflow transitions and event writes while
-- removing the legacy global profiles.role='admin' authorization dependency.
-- It does not modify the five provider/self-service RLS policies.

create or replace function public.review_professional_application(
  p_application_id uuid,
  p_decision text,
  p_reviewer_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor_id uuid := (select auth.uid());
  v_application public.professional_applications%rowtype;
  v_profile public.professional_profiles%rowtype;
  v_next_status text;
  v_profile_status text;
  v_note text := nullif(btrim(p_reviewer_note), '');
begin
  if v_actor_id is null
     or not coalesce(private.has_platform_capability('marketplace_moderator'), false) then
    raise exception using errcode = '42501', message = 'marketplace_moderator_required';
  end if;

  if p_decision is null or p_decision not in ('approve', 'request_changes', 'reject') then
    raise exception using errcode = '22023', message = 'invalid_professional_application_decision';
  end if;

  if p_decision in ('request_changes', 'reject')
     and (v_note is null or length(v_note) < 5 or length(v_note) > 2000) then
    raise exception using errcode = '22023', message = 'professional_application_reviewer_note_required';
  end if;

  select *
    into v_application
  from public.professional_applications
  where id = p_application_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'professional_application_not_found';
  end if;

  if v_application.application_status not in ('submitted', 'under_review') then
    raise exception using errcode = '22023', message = 'professional_application_not_awaiting_review';
  end if;

  if v_application.professional_profile_id is null then
    raise exception using errcode = '23514', message = 'professional_application_profile_missing';
  end if;

  select *
    into v_profile
  from public.professional_profiles
  where id = v_application.professional_profile_id
    and provider_account_id = v_application.provider_account_id
    and user_id = v_application.user_id
  for update;

  if not found or v_profile.publication_status <> 'pending_review' then
    raise exception using errcode = '23514', message = 'professional_profile_not_pending_review';
  end if;

  if p_decision = 'approve' then
    v_next_status := 'approved';
    v_profile_status := 'published';
  elsif p_decision = 'request_changes' then
    v_next_status := 'changes_requested';
    v_profile_status := 'rejected';
  else
    v_next_status := 'rejected';
    v_profile_status := 'rejected';
  end if;

  update public.professional_profiles
  set publication_status = v_profile_status,
      discoverable = (p_decision = 'approve'),
      rejection_reason = case when p_decision = 'approve' then null else v_note end
  where id = v_profile.id;

  update public.professional_applications
  set application_status = v_next_status,
      reviewed_at = now(),
      reviewed_by = v_actor_id,
      reviewer_note = v_note,
      updated_at = now()
  where id = v_application.id;

  insert into public.professional_application_events (
    application_id, actor_user_id, event_type, from_status, to_status, event_data
  )
  values (
    v_application.id,
    v_actor_id,
    'administrator_decision',
    v_application.application_status,
    v_next_status,
    jsonb_build_object(
      'decision', p_decision,
      'reviewer_note', v_note,
      'professional_profile_id', v_profile.id
    )
  );

  return jsonb_build_object(
    'application_id', v_application.id,
    'application_status', v_next_status,
    'professional_profile_id', v_profile.id,
    'publication_status', v_profile_status
  );
end;
$function$;

create or replace function private.get_independent_review_moderation_queue(p_limit integer default 50)
returns table (
  review_id uuid,
  appointment_id uuid,
  professional_profile_id uuid,
  professional_name text,
  customer_id uuid,
  rating smallint,
  comment text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if not coalesce(private.has_platform_capability('marketplace_moderator'), false) then
    raise exception using errcode = '42501', message = 'marketplace_moderator_required';
  end if;

  return query
  select
    review_record.id,
    review_record.appointment_id,
    review_record.professional_profile_id,
    professional_record.display_name,
    review_record.customer_id,
    review_record.rating,
    review_record.comment,
    review_record.created_at
  from public.independent_appointment_reviews review_record
  join public.professional_profiles professional_record
    on professional_record.id = review_record.professional_profile_id
  where review_record.status = 'pending_review'
  order by review_record.created_at asc
  limit greatest(1, least(coalesce(p_limit, 50), 100));
end;
$function$;

create or replace function private.moderate_independent_appointment_review(
  p_review_id uuid,
  p_decision text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_old text;
  v_new text;
begin
  if v_uid is null
     or not coalesce(private.has_platform_capability('marketplace_moderator'), false) then
    raise exception using errcode = '42501', message = 'marketplace_moderator_required';
  end if;

  if p_decision is null or p_decision not in ('publish', 'hide', 'reject') then
    raise exception using errcode = '22023', message = 'invalid_review_moderation_decision';
  end if;

  if p_reason is not null and length(p_reason) > 500 then
    raise exception using errcode = '22023', message = 'moderation_reason_too_long';
  end if;

  v_new := case p_decision
    when 'publish' then 'published'
    when 'hide' then 'hidden'
    else 'rejected'
  end;

  select status
    into v_old
  from public.independent_appointment_reviews
  where id = p_review_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'review_not_found';
  end if;

  if v_old not in ('pending_review', 'published', 'hidden') then
    raise exception using errcode = '22023', message = 'review_cannot_be_moderated_from_current_state';
  end if;

  update public.independent_appointment_reviews
  set status = v_new,
      moderation_reason = nullif(btrim(p_reason), ''),
      moderated_by = v_uid,
      moderated_at = now(),
      updated_at = now()
  where id = p_review_id;

  insert into public.independent_appointment_review_events (
    review_id, appointment_id, professional_profile_id, actor_id,
    event_type, from_status, to_status, reason
  )
  select
    review_record.id,
    review_record.appointment_id,
    review_record.professional_profile_id,
    v_uid,
    case v_new
      when 'published' then 'review.published'
      when 'hidden' then 'review.hidden'
      else 'review.rejected'
    end,
    v_old,
    v_new,
    p_reason
  from public.independent_appointment_reviews review_record
  where review_record.id = p_review_id;
end;
$function$;

create or replace function public.guard_professional_publication_fields()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_is_moderator boolean;
begin
  -- Service-role and database-owner trigger invocations do not carry a user
  -- capability context. Do not call the authenticated-only helper for them.
  v_is_moderator := case
    when current_user in ('service_role', 'postgres', 'supabase_admin') then false
    else coalesce(private.has_platform_capability('marketplace_moderator'), false)
  end;
  if tg_table_name = 'professional_profiles' then
    if tg_op = 'INSERT' then
      if new.publication_status not in ('draft', 'pending_review')
         or new.published_at is not null or new.reviewed_by is not null
         or new.reviewed_at is not null or new.rejection_reason is not null then
        raise exception using errcode = '42501', message = 'new_professional_profiles_must_enter_unreviewed';
      end if;
      new.discoverable := false;
      if new.publication_status = 'pending_review' and new.submitted_at is null then
        new.submitted_at := now();
      end if;
    else
      if new.id is distinct from old.id
         or new.user_id is distinct from old.user_id
         or new.provider_account_id is distinct from old.provider_account_id then
        raise exception using errcode = '55000', message = 'professional_profile_identity_and_provider_link_are_immutable';
      end if;

      if not v_is_moderator then
        if new.publication_status is distinct from old.publication_status
           and not (new.publication_status = 'pending_review' and old.publication_status in ('draft', 'rejected')) then
          raise exception using errcode = '42501', message = 'marketplace_moderator_required_for_profile_review_transition';
        end if;
        if new.published_at is distinct from old.published_at
           or new.reviewed_by is distinct from old.reviewed_by
           or new.reviewed_at is distinct from old.reviewed_at
           or new.rejection_reason is distinct from old.rejection_reason then
          raise exception using errcode = '42501', message = 'professional_review_metadata_is_moderator_controlled';
        end if;
        if new.publication_status = 'pending_review'
           and old.publication_status is distinct from 'pending_review' then
          new.submitted_at := now();
        end if;
      else
        if new.published_at is distinct from old.published_at
           or new.reviewed_by is distinct from old.reviewed_by
           or new.reviewed_at is distinct from old.reviewed_at then
          raise exception using errcode = '42501', message = 'professional_reviewer_identity_and_timestamps_are_database_controlled';
        end if;

        if new.publication_status is distinct from old.publication_status then
          if new.publication_status in ('published', 'rejected') and old.publication_status <> 'pending_review' then
            raise exception using errcode = '22023', message = 'profiles_can_only_be_approved_or_rejected_from_pending_review';
          elsif new.publication_status = 'suspended' and old.publication_status <> 'published' then
            raise exception using errcode = '22023', message = 'only_published_profiles_can_be_suspended';
          elsif new.publication_status = 'archived'
             and old.publication_status not in ('published', 'rejected', 'suspended') then
            raise exception using errcode = '22023', message = 'only_reviewed_profiles_can_be_archived';
          end if;

          if new.publication_status = 'published' then
            new.published_at := now();
            new.reviewed_by := auth.uid();
            new.reviewed_at := now();
            new.rejection_reason := null;
          elsif new.publication_status = 'rejected' then
            new.published_at := null;
            new.reviewed_by := auth.uid();
            new.reviewed_at := now();
            if nullif(btrim(new.rejection_reason), '') is null then
              raise exception using errcode = '22023', message = 'professional_profile_rejection_reason_required';
            end if;
          elsif new.publication_status = 'suspended' then
            new.published_at := null;
            new.reviewed_by := auth.uid();
            new.reviewed_at := now();
            if nullif(btrim(new.rejection_reason), '') is null then
              raise exception using errcode = '22023', message = 'professional_profile_suspension_reason_required';
            end if;
          elsif new.publication_status = 'archived' then
            new.published_at := null;
            new.reviewed_by := auth.uid();
            new.reviewed_at := now();
          end if;
        elsif new.rejection_reason is distinct from old.rejection_reason then
          raise exception using errcode = '42501', message = 'professional_review_reason_can_only_change_during_review_transition';
        end if;
      end if;
      new.discoverable := (new.publication_status = 'published');
    end if;

  elsif tg_table_name = 'professional_portfolio_items' then
    if tg_op = 'INSERT' then
      if new.moderation_status <> 'pending'
         or new.reviewed_by is not null or new.reviewed_at is not null
         or new.moderation_note is not null or new.visibility = 'public' then
        raise exception using errcode = '42501', message = 'new_portfolio_items_must_enter_pending_moderation';
      end if;
      new.visibility := 'hidden';
    else
      if new.id is distinct from old.id
         or new.professional_profile_id is distinct from old.professional_profile_id
         or new.provider_account_id is distinct from old.provider_account_id then
        raise exception using errcode = '55000', message = 'portfolio_item_identity_and_provider_link_are_immutable';
      end if;

      if not v_is_moderator then
        if new.moderation_status is distinct from old.moderation_status
           and not (old.moderation_status = 'rejected' and new.moderation_status = 'pending') then
          raise exception using errcode = '42501', message = 'marketplace_moderator_required_for_portfolio_moderation';
        end if;
        if new.reviewed_by is distinct from old.reviewed_by
           or new.reviewed_at is distinct from old.reviewed_at
           or new.moderation_note is distinct from old.moderation_note then
          if not (old.moderation_status = 'rejected' and new.moderation_status = 'pending'
                  and new.reviewed_by is null and new.reviewed_at is null and new.moderation_note is null) then
            raise exception using errcode = '42501', message = 'portfolio_review_metadata_is_moderator_controlled';
          end if;
        end if;
        if new.visibility = 'public' then
          raise exception using errcode = '42501', message = 'portfolio_items_cannot_be_public_before_approval';
        end if;
      else
        if new.reviewed_by is distinct from old.reviewed_by or new.reviewed_at is distinct from old.reviewed_at then
          raise exception using errcode = '42501', message = 'portfolio_reviewer_identity_and_timestamps_are_database_controlled';
        end if;
        if new.moderation_status is distinct from old.moderation_status then
          if not (
            (old.moderation_status = 'pending' and new.moderation_status in ('approved', 'rejected'))
            or (old.moderation_status = 'approved' and new.moderation_status = 'rejected')
          ) then
            raise exception using errcode = '22023', message = 'invalid_portfolio_moderation_transition';
          end if;
          new.reviewed_by := auth.uid();
          new.reviewed_at := now();
          if new.moderation_status = 'approved' then
            new.moderation_note := null;
          elsif new.moderation_status = 'rejected' and nullif(btrim(new.moderation_note), '') is null then
            raise exception using errcode = '22023', message = 'portfolio_rejection_moderation_note_required';
          end if;
        elsif new.moderation_note is distinct from old.moderation_note then
          raise exception using errcode = '42501', message = 'portfolio_moderation_note_can_only_change_during_review_transition';
        end if;
      end if;
      new.visibility := case when new.moderation_status = 'approved' then 'public' else 'hidden' end;
    end if;
  end if;
  return new;
end;
$function$;

create or replace function public.guard_professional_verification_workflow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_is_moderator boolean := coalesce(private.has_platform_capability('marketplace_moderator'), false);
begin
  if tg_op = 'INSERT' then
    if new.status <> 'not_submitted'
       or new.reviewed_by is not null or new.reviewed_at is not null
       or new.reviewer_note is not null or new.expires_at is not null then
      raise exception using errcode = '42501', message = 'verification_records_must_begin_not_submitted';
    end if;
  else
    if new.id is distinct from old.id
       or new.professional_profile_id is distinct from old.professional_profile_id
       or new.provider_account_id is distinct from old.provider_account_id then
      raise exception using errcode = '55000', message = 'verification_identity_and_provider_link_are_immutable';
    end if;

    if not v_is_moderator then
      if new.status is distinct from old.status then
        if not (
          (old.status = 'not_submitted' and new.status = 'submitted')
          or (old.status = 'rejected' and new.status = 'submitted')
        ) then
          raise exception using errcode = '42501', message = 'marketplace_moderator_required_for_verification_review';
        end if;
        if not private.professional_verification_has_documents(new.id) then
          raise exception using errcode = '23514', message = 'verification_documents_required_before_submission';
        end if;
        new.submitted_at := now();
      end if;
      if new.reviewed_by is distinct from old.reviewed_by
         or new.reviewed_at is distinct from old.reviewed_at
         or new.reviewer_note is distinct from old.reviewer_note
         or new.expires_at is distinct from old.expires_at then
        raise exception using errcode = '42501', message = 'verification_review_metadata_is_moderator_controlled';
      end if;
    else
      if new.reviewed_by is distinct from old.reviewed_by or new.reviewed_at is distinct from old.reviewed_at then
        raise exception using errcode = '42501', message = 'verification_reviewer_identity_and_timestamps_are_database_controlled';
      end if;
      if new.status is distinct from old.status then
        if not (
          (old.status = 'submitted' and new.status = 'under_review')
          or (old.status = 'under_review' and new.status in ('verified', 'rejected'))
          or (old.status = 'verified' and new.status = 'expired')
        ) then
          raise exception using errcode = '22023', message = 'invalid_verification_review_transition';
        end if;
        new.reviewed_by := auth.uid();
        new.reviewed_at := now();
        if new.status = 'rejected' and nullif(btrim(new.reviewer_note), '') is null then
          raise exception using errcode = '22023', message = 'verification_rejection_reviewer_note_required';
        end if;
        if new.status = 'verified' and new.expires_at is not null and new.expires_at <= now() then
          raise exception using errcode = '22023', message = 'verification_expiry_must_be_in_future';
        end if;
      elsif new.reviewer_note is distinct from old.reviewer_note
         or new.expires_at is distinct from old.expires_at then
        raise exception using errcode = '42501', message = 'verification_review_metadata_can_only_change_during_review_transition';
      end if;
    end if;
  end if;
  return new;
end;
$function$;

create or replace function private.guard_approved_portfolio_content_immutable()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if old.moderation_status = 'approved'
     and current_user not in ('postgres', 'supabase_admin')
     and (
       new.title is distinct from old.title
       or new.description is distinct from old.description
       or new.media_path is distinct from old.media_path
       or new.media_kind is distinct from old.media_kind
     ) then
    raise exception using errcode = '55000',
      message = 'approved_portfolio_content_immutable_create_new_item_for_review';
  end if;
  return new;
end;
$function$;

revoke all on function public.review_professional_application(uuid, text, text)
  from public, anon, service_role;
grant execute on function public.review_professional_application(uuid, text, text)
  to authenticated;

revoke all on function private.get_independent_review_moderation_queue(integer)
  from public, anon, service_role;
grant execute on function private.get_independent_review_moderation_queue(integer)
  to authenticated;

revoke all on function private.moderate_independent_appointment_review(uuid, text, text)
  from public, anon, service_role;
grant execute on function private.moderate_independent_appointment_review(uuid, text, text)
  to authenticated;


revoke all on function public.get_independent_review_moderation_queue(integer)
  from public, anon, service_role;
grant execute on function public.get_independent_review_moderation_queue(integer)
  to authenticated;

revoke all on function public.moderate_independent_appointment_review(uuid, text, text)
  from public, anon, service_role;
grant execute on function public.moderate_independent_appointment_review(uuid, text, text)
  to authenticated;

comment on function private.guard_approved_portfolio_content_immutable() is
  'Approved portfolio content remains immutable for moderators and ordinary users. Content changes require a new item and moderation review; trusted database operators remain separately controlled.';
