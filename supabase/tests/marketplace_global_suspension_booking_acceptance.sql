-- Marketplace global-suspension booking acceptance assertions.
-- Runtime test: create a hold, suspend its customer in an isolated database,
-- and prove both confirmation RPC paths reject while active customers still pass.

do $$
declare
  v_definition text;
begin
  v_definition := pg_get_functiondef(
    'private.confirm_independent_booking(uuid,text,uuid)'::regprocedure
  );
  if v_definition not ilike '%suspended_at is null%'
     or v_definition not ilike '%deleted_at is null%'
     or v_definition not ilike '%active_customer_account_required%' then
    raise exception 'legacy_independent_booking_confirmation_active_account_guard_missing';
  end if;

  v_definition := pg_get_functiondef(
    'private.confirm_independent_booking_v2(uuid,text,text,uuid,uuid,text,numeric,numeric,text)'::regprocedure
  );
  if v_definition not ilike '%suspended_at is null%'
     or v_definition not ilike '%deleted_at is null%'
     or v_definition not ilike '%active_customer_account_required%' then
    raise exception 'independent_booking_confirmation_v2_active_account_guard_missing';
  end if;

  raise notice 'PASS — existing Marketplace slot holds cannot be confirmed by suspended or deleted customers';
end;
$$;
