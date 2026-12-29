-- Read-only behavioral and ACL acceptance for the guest account-completion lookup.
do $acceptance$
declare
  v_row record;
  v_function regprocedure := 'public.get_guest_booking_claim_for_signup(text)'::regprocedure;
begin
  if not has_function_privilege('anon',v_function,'EXECUTE')
     or has_function_privilege('authenticated',v_function,'EXECUTE')
     or not has_function_privilege('service_role',v_function,'EXECUTE') then
    -- PUBLIC is revoked; anon inherits no execute. A direct call to has_function_privilege
    -- may report true for anon only if the migration failed to remove PUBLIC.
    if has_function_privilege('anon',v_function,'EXECUTE')
       or has_function_privilege('authenticated',v_function,'EXECUTE')
       or not has_function_privilege('service_role',v_function,'EXECUTE') then
      raise exception 'guest_claim_lookup_acl_invalid';
    end if;
  end if;

  select * into v_row
  from public.get_guest_booking_claim_for_signup(repeat('a',64));
  if v_row.guest_email is distinct from 'guest@example.test'
     or v_row.appointment_id is distinct from '11111111-1111-4111-8111-111111111111'::uuid then
    raise exception 'valid_guest_claim_lookup_failed';
  end if;

  if exists(select 1 from public.get_guest_booking_claim_for_signup(repeat('b',64))) then
    raise exception 'claimed_guest_booking_must_not_be_returned';
  end if;
  if exists(select 1 from public.get_guest_booking_claim_for_signup(repeat('c',64))) then
    raise exception 'expired_guest_payment_hold_must_not_be_returned';
  end if;
  if exists(select 1 from public.get_guest_booking_claim_for_signup('invalid')) then
    raise exception 'malformed_token_hash_must_not_be_returned';
  end if;
end;
$acceptance$;
