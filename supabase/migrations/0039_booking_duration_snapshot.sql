-- 0039: persist the booked service-duration snapshot for future historical analysis.
begin;
update public.appointments
set service_duration_min_snapshot=greatest(1,round(extract(epoch from (ends_at-starts_at))/60)::integer)
where service_duration_min_snapshot is null and ends_at is not null;

do $$
declare v_def text;
begin
 select pg_get_functiondef('public.book_appointment_for_salon(uuid,uuid,uuid,uuid,uuid,timestamp with time zone,text,text)'::regprocedure) into v_def;
 v_def:=replace(v_def,'salon_id,branch_id,payment_hold_expires_at','salon_id,branch_id,payment_hold_expires_at,service_duration_min_snapshot');
 v_def:=replace(v_def,'v_svc.price,left(p_notes,500),p_key,p_salon,p_branch,v_hold_expires_at','v_svc.price,left(p_notes,500),p_key,p_salon,p_branch,v_hold_expires_at,v_svc.duration_min');
 execute v_def;
end $$;
commit;