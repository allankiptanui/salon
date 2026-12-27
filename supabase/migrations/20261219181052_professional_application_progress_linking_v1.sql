-- Link the resumable application to its actual provider/profile records and
-- derive progress from persisted setup data rather than client-supplied flags.

alter table public.professional_applications
  add column if not exists professional_profile_id uuid
    references public.professional_profiles(id) on delete set null;

create unique index if not exists professional_applications_profile_uq
  on public.professional_applications(professional_profile_id)
  where professional_profile_id is not null;

create or replace function public.guard_professional_application_profile_link()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_profile_user_id uuid;
  v_profile_provider_id uuid;
begin
  if new.professional_profile_id is null then
    return new;
  end if;

  select user_id, provider_account_id
    into v_profile_user_id, v_profile_provider_id
  from public.professional_profiles
  where id = new.professional_profile_id;

  if not found
     or v_profile_user_id is distinct from new.user_id
     or v_profile_provider_id is distinct from new.provider_account_id then
    raise exception 'professional_application_profile_link_mismatch';
  end if;

  return new;
end;
$function$;

revoke all on function public.guard_professional_application_profile_link() from public, anon, authenticated;
drop trigger if exists professional_application_profile_link_guard on public.professional_applications;
create trigger professional_application_profile_link_guard
  before insert or update of user_id, provider_account_id, professional_profile_id
  on public.professional_applications
  for each row execute function public.guard_professional_application_profile_link();

-- Preserve the existing authenticated account-creation contract, but link the
-- newly created independent account to the applicant in the same transaction.
create or replace function public.create_independent_provider_account(p_account_name text default null)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_actor_id uuid := (select auth.uid());
  v_profile_active boolean;
  v_provider_account_id uuid;
  v_account_name text := nullif(btrim(p_account_name), '');
  v_application_id uuid;
begin
  if v_actor_id is null then raise exception 'authentication_required'; end if;
  if p_account_name is not null and length(btrim(p_account_name)) not between 1 and 120 then
    raise exception 'provider_account_name_invalid';
  end if;

  select (suspended_at is null and deleted_at is null)
    into v_profile_active
  from public.profiles where id = v_actor_id;
  if not found or not v_profile_active then
    raise exception 'active_profile_required';
  end if;

  select id into v_application_id
  from public.professional_applications
  where user_id = v_actor_id
  for update;

  insert into public.provider_accounts(provider_type, account_name, status, created_by)
  values ('independent', v_account_name, 'active', v_actor_id)
  returning id into v_provider_account_id;

  insert into public.provider_account_memberships(provider_account_id, user_id, role, active, invited_by)
  values (v_provider_account_id, v_actor_id, 'owner', true, v_actor_id);

  insert into public.provider_account_events(provider_account_id, actor_user_id, event_type, event_data)
  values (v_provider_account_id, v_actor_id, 'independent_provider_account_created',
    jsonb_build_object('provider_type','independent'));

  if v_application_id is not null then
    update public.professional_applications
      set provider_account_id = v_provider_account_id,
          updated_at = now()
    where id = v_application_id
      and (provider_account_id is null or provider_account_id = v_provider_account_id);

    if not found then
      raise exception 'professional_application_provider_link_conflict';
    end if;

    insert into public.professional_application_events(
      application_id, actor_user_id, event_type, to_status, event_data
    ) values (
      v_application_id, v_actor_id, 'provider_account_linked', 'draft',
      jsonb_build_object('provider_account_id', v_provider_account_id)
    );
  end if;

  return v_provider_account_id;
end;
$function$;

revoke all on function public.create_independent_provider_account(text) from public, anon;
grant execute on function public.create_independent_provider_account(text) to authenticated, service_role;

comment on column public.professional_applications.professional_profile_id is
  'The single professional profile created for this application; database guard enforces matching applicant and provider account.';
