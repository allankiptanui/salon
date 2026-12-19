
create or replace function private.professional_verification_has_documents(p_verification_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
 select exists(
   select 1 from public.professional_verification_documents d
   where d.verification_id=p_verification_id
 )
$$;
revoke all on function private.professional_verification_has_documents(uuid) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.professional_verification_has_documents(uuid) to authenticated;

create or replace function public.guard_professional_verification_workflow()
returns trigger
language plpgsql
set search_path = pg_catalog, public, auth, private
as $$
declare v_is_admin boolean := coalesce(private.is_platform_admin(),false);
begin
 if tg_op='INSERT' then
   if not v_is_admin and (
     new.status<>'not_submitted'
     or new.reviewed_by is not null
     or new.reviewed_at is not null
     or new.reviewer_note is not null
     or new.expires_at is not null
   ) then
     raise exception 'Verification records must begin as not submitted';
   end if;
 elsif not v_is_admin then
   if new.status is distinct from old.status then
     if not (
       (old.status='not_submitted' and new.status='submitted')
       or (old.status='rejected' and new.status='submitted')
     ) then
       raise exception 'Only platform administrators can change verification review status';
     end if;
     if not private.professional_verification_has_documents(new.id) then
       raise exception 'At least one verification document is required before submission';
     end if;
     new.submitted_at:=now();
   end if;
   if new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at
     or new.reviewer_note is distinct from old.reviewer_note
     or new.expires_at is distinct from old.expires_at then
     raise exception 'Verification review metadata is controlled by platform administrators';
   end if;
 elsif new.status is distinct from old.status then
   if not (
     (old.status='submitted' and new.status='under_review')
     or (old.status='under_review' and new.status in ('verified','rejected'))
     or (old.status='verified' and new.status='expired')
   ) then
     raise exception 'Invalid verification review transition';
   end if;
   new.reviewed_by:=auth.uid();
   new.reviewed_at:=now();
   if new.status='rejected' and nullif(btrim(new.reviewer_note),'') is null then
     raise exception 'A reviewer note is required when rejecting verification';
   end if;
   if new.status='verified' and new.expires_at is not null and new.expires_at<=now() then
     raise exception 'Verification expiry must be in the future';
   end if;
 end if;
 return new;
end;
$$;
revoke all on function public.guard_professional_verification_workflow() from public, anon;
