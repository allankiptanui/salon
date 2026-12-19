
alter table public.independent_appointments
  drop constraint independent_appointments_destination_mode_check;
alter table public.independent_appointments
  add constraint independent_appointments_destination_mode_check
  check (
    (delivery_mode='studio' and customer_destination_id is null)
    or (delivery_mode='mobile' and provider_location_id is null)
  );

create or replace function private.enforce_mobile_booking_destination()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.delivery_mode='mobile' and new.customer_destination_id is null then
    raise exception 'mobile_destination_required';
  end if;
  if new.delivery_mode='studio' and new.customer_destination_id is not null then
    raise exception 'studio_booking_cannot_have_mobile_destination';
  end if;
  return null;
end;
$function$;

revoke all on function private.enforce_mobile_booking_destination() from public,anon,authenticated;

create constraint trigger independent_appointment_destination_integrity
after insert or update of delivery_mode,customer_destination_id
on public.independent_appointments
deferrable initially deferred
for each row execute function private.enforce_mobile_booking_destination();
