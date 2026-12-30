-- Rollback-only behavioural acceptance for salon vs independent provider ownership.
-- Applies the production provider-account ownership migration to an isolated PostgreSQL
-- fixture and tests its actual constraint, trigger, RPC and audit behaviour.

begin;
do $test$
declare
  v_owner uuid := '00000000-0000-0000-0000-000000000201';
  v_other uuid := '00000000-0000-0000-0000-000000000202';
  v_salon uuid := '10000000-0000-0000-0000-000000000201';
  v_salon_account uuid;
  v_independent_account uuid;
  v_events integer;
begin
  insert into public.profiles(id,role) values(v_owner,'customer'),(v_other,'customer');
  insert into public.salons(id) values(v_salon);
  insert into public.salon_memberships(salon_id,user_id,active) values(v_salon,v_owner,true);
  insert into public.staff_profiles(user_id) values(v_owner);

  select id into v_salon_account
  from public.provider_accounts
  where provider_type='salon' and salon_id=v_salon;
  if v_salon_account is null then raise exception 'salon_provider_account_trigger_missing'; end if;

  perform set_config('request.jwt.claim.sub',v_other::text,true);
  perform set_config('role','authenticated',true);
  v_independent_account:=public.create_independent_provider_account('Synthetic Independent Provider');
  if not exists(
    select 1 from public.provider_account_memberships
    where provider_account_id=v_independent_account and user_id=v_other
      and role='owner' and active
  ) then raise exception 'independent_owner_membership_not_created_atomically'; end if;

  perform set_config('role','service_role',true);
  begin
    insert into public.provider_account_memberships(
      provider_account_id,user_id,role,active,invited_by
    ) values(v_salon_account,v_other,'assistant',true,v_other);
    raise exception 'salon_account_accepted_independent_membership';
  exception when others then
    if sqlerrm='salon_account_accepted_independent_membership' then raise; end if;
    if sqlerrm <> 'provider_membership_requires_independent_account' then raise; end if;
  end;

  begin
    insert into public.provider_accounts(provider_type,salon_id)
    values('independent',v_salon);
    raise exception 'independent_account_accepted_salon_owner_reference';
  exception when check_violation then null;
  end;

  begin
    insert into public.provider_accounts(provider_type,salon_id)
    values('salon',null);
    raise exception 'salon_account_without_salon_reference_was_accepted';
  exception when check_violation then null;
  end;

  select count(*) into v_events
  from public.provider_account_events
  where provider_account_id in (v_salon_account,v_independent_account);
  if v_events < 2 then raise exception 'provider_account_audit_events_missing: %',v_events; end if;

  begin
    update public.provider_account_events
    set event_type='tampered'
    where provider_account_id=v_independent_account;
    raise exception 'provider_account_event_mutation_was_allowed';
  exception when others then
    if sqlerrm='provider_account_event_mutation_was_allowed' then raise; end if;
    if sqlerrm <> 'provider_account_events_are_append_only' then raise; end if;
  end;

  if not exists(select 1 from public.salon_memberships where salon_id=v_salon and user_id=v_owner and active)
     or not exists(select 1 from public.staff_profiles where user_id=v_owner) then
    raise exception 'salon_employee_membership_model_was_not_preserved';
  end if;
end
$test$;
rollback;
select 'PASS — salon/independent ownership separation, atomic independent owner membership, rejection of cross-model membership, append-only audit and salon staff model; all fixtures rolled back' as result;
