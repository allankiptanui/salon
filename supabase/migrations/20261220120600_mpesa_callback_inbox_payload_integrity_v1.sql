create or replace function public.store_mpesa_callback_for_later_v2(
  p_checkout_request_id text,
  p_merchant_request_id text,
  p_payload jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.mpesa_callback_inbox%rowtype;
begin
  if nullif(trim(p_checkout_request_id),'') is null
     or nullif(trim(p_merchant_request_id),'') is null
     or p_payload is null then
    raise exception 'invalid_callback';
  end if;

  insert into public.mpesa_callback_inbox(
    checkout_request_id,
    merchant_request_id,
    payload,
    received_at
  ) values (
    p_checkout_request_id,
    p_merchant_request_id,
    p_payload,
    now()
  )
  on conflict(checkout_request_id,merchant_request_id) do nothing;

  select * into v_existing
  from public.mpesa_callback_inbox
  where checkout_request_id=p_checkout_request_id
    and merchant_request_id=p_merchant_request_id
  for update;

  if not found then
    raise exception 'callback_inbox_unavailable';
  end if;

  if v_existing.payload is distinct from p_payload then
    if v_existing.processed_at is null then
      update public.mpesa_callback_inbox
      set last_error='duplicate_callback_payload_mismatch'
      where id=v_existing.id and processed_at is null;
    end if;
    return false;
  end if;

  return true;
end;
$function$;

create or replace function public.store_mpesa_callback_for_later(
  p_checkout_request_id text,
  p_merchant_request_id text,
  p_payload jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform public.store_mpesa_callback_for_later_v2(
    p_checkout_request_id,
    p_merchant_request_id,
    p_payload
  );
end;
$function$;

revoke all on function public.store_mpesa_callback_for_later_v2(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.store_mpesa_callback_for_later_v2(text,text,jsonb) to service_role;
revoke all on function public.store_mpesa_callback_for_later(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.store_mpesa_callback_for_later(text,text,jsonb) to service_role;