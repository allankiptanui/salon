-- Write receptionist handover and acknowledgement audit events in the same
-- transaction as the handover change, so audit failures cannot be silently lost.
create or replace function public.audit_reception_shift_handover()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs (
      actor_id, salon_id, action, entity, entity_id, meta
    ) values (
      new.created_by,
      new.salon_id,
      'reception.shift_handover_recorded',
      'reception_shift_handover',
      new.id,
      jsonb_build_object(
        'branch_id', new.branch_id,
        'open_queue_count', new.open_queue_count,
        'pending_appointment_count', new.pending_appointment_count,
        'cash_variance', new.cash_variance
      )
    );
  elsif tg_op = 'UPDATE'
    and old.acknowledged_at is null
    and new.acknowledged_at is not null
    and new.acknowledged_by is not null then
    insert into public.audit_logs (
      actor_id, salon_id, action, entity, entity_id, meta
    ) values (
      new.acknowledged_by,
      new.salon_id,
      'reception.shift_handover_acknowledged',
      'reception_shift_handover',
      new.id,
      jsonb_build_object(
        'branch_id', new.branch_id,
        'created_by', new.created_by
      )
    );
  end if;
  return new;
end;
$$;

revoke all on function public.audit_reception_shift_handover() from public, anon, authenticated;

drop trigger if exists reception_shift_handover_audit_trigger on public.reception_shift_handovers;
create trigger reception_shift_handover_audit_trigger
after insert or update of acknowledged_by, acknowledged_at
on public.reception_shift_handovers
for each row execute function public.audit_reception_shift_handover();
