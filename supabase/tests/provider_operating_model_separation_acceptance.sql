-- Transactional contract test: salon-employed stylists and independent providers
-- remain separate provider models. No persistent test records are created.
begin;

do $test$
declare
  v_user uuid;
  v_salon_provider uuid;
  v_constraint_count integer;
  v_trigger_count integer;
begin
  select id into v_user
  from public.profiles
  where suspended_at is null and deleted_at is null
  order by created_at,id limit 1;
  if v_user is null then raise exception 'active_test_profile_required'; end if;

  select id into v_salon_provider
  from public.provider_accounts
  where provider_type='salon'
  order by created_at,id limit 1;
  if v_salon_provider is null then raise exception 'existing_salon_provider_account_required'; end if;

  -- Schema-level separation is mandatory, not a frontend convention.
  select count(*) into v_constraint_count
  from pg_constraint
  where conrelid='public.provider_accounts'::regclass
    and conname='provider_accounts_type_owner_check';
  if v_constraint_count<>1 then raise exception 'provider_account_type_owner_constraint_missing'; end if;

  select count(*) into v_constraint_count
  from pg_constraint
  where conrelid='public.independent_services'::regclass
    and conname='independent_services_delivery_modes_check';
  if v_constraint_count<>1 then raise exception 'independent_service_delivery_modes_constraint_missing'; end if;

  select count(*) into v_constraint_count
  from pg_constraint
  where conrelid='public.independent_appointments'::regclass
    and conname='independent_appointments_delivery_mode_check';
  if v_constraint_count<>1 then raise exception 'independent_appointment_delivery_mode_constraint_missing'; end if;

  select count(*) into v_trigger_count
  from pg_trigger
  where tgrelid='public.provider_account_memberships'::regclass
    and tgname='provider_account_membership_guard_trg' and not tgisinternal;
  if v_trigger_count<>1 then raise exception 'independent_membership_guard_trigger_missing'; end if;

  select count(*) into v_trigger_count
  from pg_trigger
  where tgrelid='public.professional_profiles'::regclass
    and tgname='professional_profiles_guard_independent_professional_record' and not tgisinternal;
  if v_trigger_count<>1 then
    -- Trigger names can vary across historical migrations; verify the attached
    -- trigger function instead of relying on a specific trigger name.
    select count(*) into v_trigger_count
    from pg_trigger t join pg_proc p on p.oid=t.tgfoid
    where t.tgrelid='public.professional_profiles'::regclass
      and p.proname='guard_independent_professional_record' and not t.tgisinternal;
  end if;
  if v_trigger_count<>1 then raise exception 'independent_professional_guard_missing'; end if;

  -- Salon provider accounts must never accept independent provider memberships.
  begin
    insert into public.provider_account_memberships(provider_account_id,user_id,role,active,invited_by)
    values(v_salon_provider,v_user,'assistant',true,v_user);
    raise exception 'salon_provider_account_accepted_independent_membership';
  exception when others then
    if sqlerrm='salon_provider_account_accepted_independent_membership' then raise; end if;
    if sqlerrm<>'provider_membership_requires_independent_account' then raise; end if;
  end;

  -- The independent professional guard must reject salon provider ownership.
  begin
    insert into public.professional_profiles(
      provider_account_id,user_id,display_name,created_by
    ) values(
      v_salon_provider,v_user,'Forbidden salon-as-independent profile',v_user
    );
    raise exception 'salon_provider_account_accepted_independent_professional_profile';
  exception when others then
    if sqlerrm='salon_provider_account_accepted_independent_professional_profile' then raise; end if;
    if sqlerrm not like '%only available to independent provider accounts%' then raise; end if;
  end;

  -- A salon employee can still be represented by the existing salon membership
  -- and staff profile model; independent account rows are not required for that.
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='salon_memberships'
  ) then raise exception 'salon_membership_model_missing'; end if;
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='staff_profiles'
  ) then raise exception 'salon_staff_profile_model_missing'; end if;
end
$test$;

rollback;
select 'PASS — salon employee/provider model separation constraints and guards verified; all test changes rolled back' as result;
