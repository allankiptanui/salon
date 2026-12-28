-- 0032: enforce single active customer tip per appointment and immutable workflow history.
begin;
create unique index if not exists appointment_tips_one_active_customer_tip
  on public.appointment_tips(salon_id,appointment_id,customer_id,staff_id)
  where status <> 'reversed';

create or replace function public.prevent_appointment_workflow_event_mutation()
returns trigger language plpgsql set search_path=public as $$
begin
  raise exception 'workflow_history_is_append_only';
end $$;
drop trigger if exists appointment_workflow_events_immutable on public.appointment_workflow_events;
create trigger appointment_workflow_events_immutable
before update or delete on public.appointment_workflow_events
for each row execute function public.prevent_appointment_workflow_event_mutation();
commit;