-- Keep QR queue lifecycle synchronized with the authoritative appointment lifecycle.
begin;
create or replace function public.sync_walkin_queue_status_from_appointment()
returns trigger
language plpgsql
security definer
set search_path=public
as $function$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  update public.walk_in_queue_entries
  set status=case
      when new.status='in_service' then 'in_service'
      when new.status='completed' then 'completed'
      when new.status in ('cancelled','no_show') then 'cancelled'
      else status
    end,
    completed_at=case when new.status='completed' then coalesce(completed_at,now()) else completed_at end,
    updated_at=now()
  where appointment_id=new.id
    and salon_id=new.salon_id
    and status in ('converted','in_service')
    and new.status in ('in_service','completed','cancelled','no_show');

  return new;
end;
$function$;
revoke all on function public.sync_walkin_queue_status_from_appointment() from public,anon,authenticated;
drop trigger if exists sync_walkin_queue_status_from_appointment on public.appointments;
create trigger sync_walkin_queue_status_from_appointment
after update of status on public.appointments
for each row execute function public.sync_walkin_queue_status_from_appointment();
commit;
