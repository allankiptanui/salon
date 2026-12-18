-- Keep the checkout intent state synchronized with its transaction outcome.
-- Late successful provider callbacks are retained even if a customer cancellation/expiry raced the callback.
create or replace function private.sync_independent_payment_intent_status()
returns trigger
language plpgsql
security definer
set search_path=pg_catalog,public,private
as $$
declare
  v_current_status text;
  v_target_status text;
begin
  v_target_status:=case new.status
    when 'pending' then 'processing'
    when 'succeeded' then 'succeeded'
    when 'failed' then 'failed'
    else null
  end;
  if v_target_status is null then return new; end if;

  select status into v_current_status
  from public.independent_appointment_payment_intents
  where id=new.payment_intent_id;

  if v_current_status is null or v_current_status=v_target_status then return new; end if;
  if v_target_status='failed' and v_current_status in ('cancelled','expired') then return new; end if;

  update public.independent_appointment_payment_intents
  set status=v_target_status
  where id=new.payment_intent_id;
  return new;
end;
$$;

create trigger independent_payment_intent_status_sync
after insert or update of status on public.independent_appointment_payments
for each row execute function private.sync_independent_payment_intent_status();

revoke all on function private.sync_independent_payment_intent_status() from public,anon,authenticated;
