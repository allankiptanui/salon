-- Persist recoverable QR credentials without storing the bearer token in plaintext.
begin;
alter table public.branch_checkin_qr
  add column if not exists token_ciphertext text,
  add column if not exists token_iv text,
  add column if not exists token_tag text;
alter table public.branch_checkin_qr
  drop constraint if exists branch_checkin_qr_encrypted_token_complete;
alter table public.branch_checkin_qr
  add constraint branch_checkin_qr_encrypted_token_complete
  check (
    (token_ciphertext is null and token_iv is null and token_tag is null)
    or (token_ciphertext is not null and token_iv is not null and token_tag is not null)
  );
drop function if exists public.rotate_branch_checkin_qr(uuid,uuid,uuid,text);
create function public.rotate_branch_checkin_qr(
  p_actor uuid,p_salon uuid,p_branch uuid,p_token_hash text,
  p_token_ciphertext text,p_token_iv text,p_token_tag text
) returns timestamptz
language plpgsql security definer set search_path=public
as $function$
declare v_created_at timestamptz:=now();
begin
  if p_token_hash is null or length(p_token_hash)<>64
     or p_token_ciphertext is null or length(p_token_ciphertext)>512
     or p_token_iv is null or length(p_token_iv)>64
     or p_token_tag is null or length(p_token_tag)>64 then
    raise exception 'invalid_qr_token';
  end if;
  if not exists(select 1 from public.salon_memberships m
    where m.salon_id=p_salon and m.user_id=p_actor and m.active
      and m.role in ('manager','admin','owner')) then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.salon_branches b
    where b.id=p_branch and b.salon_id=p_salon and b.active) then raise exception 'branch_not_found'; end if;
  if not exists(select 1 from public.salon_memberships m
    where m.salon_id=p_salon and m.user_id=p_actor and m.active and m.role in ('admin','owner'))
    and not exists(select 1 from public.salon_branch_assignments a
      where a.salon_id=p_salon and a.user_id=p_actor and a.branch_id=p_branch and a.active) then
    raise exception 'forbidden';
  end if;
  perform 1 from public.salon_branches where id=p_branch and salon_id=p_salon for update;
  update public.branch_checkin_qr set active=false,revoked_at=v_created_at
    where salon_id=p_salon and branch_id=p_branch and active and revoked_at is null;
  insert into public.branch_checkin_qr(
    salon_id,branch_id,token_hash,token_ciphertext,token_iv,token_tag,active,created_by
  ) values(p_salon,p_branch,p_token_hash,p_token_ciphertext,p_token_iv,p_token_tag,true,p_actor);
  insert into public.audit_logs(actor_id,salon_id,action,entity,meta)
  values(p_actor,p_salon,'branch.checkin_qr_rotated','branch_checkin_qr',jsonb_build_object('branch_id',p_branch));
  return v_created_at;
end;
$function$;
revoke all on function public.rotate_branch_checkin_qr(uuid,uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.rotate_branch_checkin_qr(uuid,uuid,uuid,text,text,text,text) to service_role;
commit;
