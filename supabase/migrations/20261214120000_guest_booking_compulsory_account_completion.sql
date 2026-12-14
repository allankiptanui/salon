-- Server-only lookup used to resume and validate compulsory guest account completion.
begin;
create or replace function public.get_guest_booking_claim_for_signup(p_token_hash text)
returns table(guest_email text, expires_at timestamptz, appointment_id uuid)
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  return query
    select a.guest_email, c.expires_at, a.id
      from public.guest_booking_claims c
      join public.appointments a on a.id=c.appointment_id and a.salon_id=c.salon_id
     where c.token_hash=decode(p_token_hash,'hex')
       and c.claimed_at is null
       and a.customer_id is null
       and a.status='pending'
       and c.expires_at>now()
       and a.payment_hold_expires_at>now()
     limit 1;
end;
$function$;
revoke all on function public.get_guest_booking_claim_for_signup(text) from public, anon, authenticated;
grant execute on function public.get_guest_booking_claim_for_signup(text) to service_role;
commit;
