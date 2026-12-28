
alter table public.subscription_features
  add column if not exists commercial_classification text not null default 'unclassified';

alter table public.subscription_features
  drop constraint if exists subscription_features_commercial_classification_check;

alter table public.subscription_features
  add constraint subscription_features_commercial_classification_check
  check (commercial_classification in ('baseline','paid','metered','unclassified'));

create or replace function public.platform_owner_set_subscription_feature_classification(
  p_feature_id uuid,
  p_classification text,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_previous text;
  v_feature_key text;
begin
  if v_actor is null
     or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
     or not exists (
       select 1
       from private.platform_owner_principal owner_record
       join public.profiles profile_record
         on profile_record.id = owner_record.user_id
       where owner_record.singleton is true
         and owner_record.user_id = v_actor
         and profile_record.suspended_at is null
         and profile_record.deleted_at is null
     )
  then
    raise exception 'platform_owner_mfa_required'
      using errcode = '42501';
  end if;

  if p_feature_id is null
     or p_classification not in ('baseline','paid','metered','unclassified')
     or p_reason is null
     or length(btrim(p_reason)) not between 12 and 1000 then
    raise exception 'invalid_subscription_feature_classification'
      using errcode = '22023';
  end if;

  select f.commercial_classification, f.feature_key
    into v_previous, v_feature_key
  from public.subscription_features f
  where f.id = p_feature_id
  for update;

  if not found then
    raise exception 'subscription_feature_not_found';
  end if;

  if v_previous = p_classification then
    raise exception 'subscription_feature_classification_unchanged';
  end if;

  update public.subscription_features
     set commercial_classification = p_classification
   where id = p_feature_id;

  insert into public.subscription_catalog_events(
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'feature',
    p_feature_id,
    'feature.classification_changed',
    v_actor,
    jsonb_build_object(
      'feature_key', v_feature_key,
      'previous_classification', v_previous,
      'new_classification', p_classification,
      'reason', btrim(p_reason)
    )
  );

  return true;
end;
$function$;

revoke all on function public.platform_owner_set_subscription_feature_classification(uuid, text, text)
  from public, anon, service_role;
grant execute on function public.platform_owner_set_subscription_feature_classification(uuid, text, text)
  to authenticated;
