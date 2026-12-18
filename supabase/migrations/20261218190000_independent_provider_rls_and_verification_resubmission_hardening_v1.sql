-- Correct provider-account correlation in independent professional RLS policies.
-- Also make rejected verification resubmission consistent across Storage, metadata,
-- and the document-parent integrity trigger.

drop policy if exists independent_services_manager_or_owner_delete on public.independent_services;
create policy independent_services_manager_or_owner_delete
on public.independent_services
for delete
to authenticated
using (
  private.provider_account_can_manage_professionals(independent_services.provider_account_id)
  or exists (
    select 1
    from public.professional_profiles p
    where p.id = independent_services.professional_profile_id
      and p.provider_account_id = independent_services.provider_account_id
      and p.user_id = (select auth.uid())
  )
);

drop policy if exists professional_availability_exceptions_owner_delete on public.professional_availability_exceptions;
create policy professional_availability_exceptions_owner_delete
on public.professional_availability_exceptions
for delete
to authenticated
using (
  private.provider_account_can_manage_professionals(professional_availability_exceptions.provider_account_id)
  or exists (
    select 1
    from public.professional_profiles p
    where p.id = professional_availability_exceptions.professional_profile_id
      and p.provider_account_id = professional_availability_exceptions.provider_account_id
      and p.user_id = (select auth.uid())
  )
);

drop policy if exists professional_availability_rules_owner_delete on public.professional_availability_rules;
create policy professional_availability_rules_owner_delete
on public.professional_availability_rules
for delete
to authenticated
using (
  private.provider_account_can_manage_professionals(professional_availability_rules.provider_account_id)
  or exists (
    select 1
    from public.professional_profiles p
    where p.id = professional_availability_rules.professional_profile_id
      and p.provider_account_id = professional_availability_rules.provider_account_id
      and p.user_id = (select auth.uid())
  )
);

drop policy if exists professional_time_off_owner_insert on public.professional_time_off;
create policy professional_time_off_owner_insert
on public.professional_time_off
for insert
to authenticated
with check (
  professional_time_off.created_by = (select auth.uid())
  and (
    private.provider_account_can_manage_professionals(professional_time_off.provider_account_id)
    or exists (
      select 1
      from public.professional_profiles p
      where p.id = professional_time_off.professional_profile_id
        and p.provider_account_id = professional_time_off.provider_account_id
        and p.user_id = (select auth.uid())
    )
  )
);

drop policy if exists professional_time_off_owner_or_manager_delete on public.professional_time_off;
create policy professional_time_off_owner_or_manager_delete
on public.professional_time_off
for delete
to authenticated
using (
  private.provider_account_can_manage_professionals(professional_time_off.provider_account_id)
  or (
    professional_time_off.status = 'pending'
    and exists (
      select 1
      from public.professional_profiles p
      where p.id = professional_time_off.professional_profile_id
        and p.provider_account_id = professional_time_off.provider_account_id
        and p.user_id = (select auth.uid())
    )
  )
);

-- A rejected verification may receive replacement documents before the owner
-- transitions it back to submitted. The path and owner checks remain unchanged.
drop policy if exists professional_verification_private_upload on storage.objects;
create policy professional_verification_private_upload
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'professional-verification'
  and exists (
    select 1
    from public.professional_verifications v
    join public.professional_profiles p
      on p.id = v.professional_profile_id
     and p.provider_account_id = v.provider_account_id
    where v.status in ('not_submitted', 'rejected')
      and p.provider_account_id::text = (storage.foldername(objects.name))[1]
      and p.id::text = (storage.foldername(objects.name))[2]
      and v.id::text = (storage.foldername(objects.name))[3]
      and p.user_id = (select auth.uid())
  )
);

create or replace function private.guard_verification_document_parent()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, storage
as $function$
begin
  if not exists (
    select 1
    from public.professional_verifications v
    join public.professional_profiles p
      on p.id = v.professional_profile_id
     and p.provider_account_id = v.provider_account_id
    join storage.objects o
      on o.bucket_id = 'professional-verification'
     and o.name = new.storage_path
    where v.id = new.verification_id
      and v.provider_account_id = new.provider_account_id
      and v.status in ('not_submitted', 'rejected')
      and p.id::text = (storage.foldername(new.storage_path))[2]
      and p.provider_account_id::text = (storage.foldername(new.storage_path))[1]
      and v.id::text = (storage.foldername(new.storage_path))[3]
      and p.user_id = new.uploaded_by
  ) then
    raise exception 'Verification document must be uploaded to the private bucket under its matching provider/profile/verification path while verification is awaiting submission or resubmission';
  end if;
  return new;
end;
$function$;

comment on function private.guard_verification_document_parent() is
'Validates that verification document metadata matches a private storage object, owner, provider, profile, and verification; supports initial submission and rejected-verification resubmission.';
