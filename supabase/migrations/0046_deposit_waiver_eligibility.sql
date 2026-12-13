-- 0046: configurable deposit-waiver eligibility with auditable policy reasons.
begin;
insert into public.salon_settings(salon_id,key,value)
select id,'deposit_waiver_enabled','1' from public.salons
on conflict(salon_id,key) do nothing;
insert into public.salon_settings(salon_id,key,value)
select id,'deposit_waiver_loyalty_min_visits','5' from public.salons
on conflict(salon_id,key) do nothing;

do $$
declare v_def text;
begin
 select pg_get_functiondef('public.manager_waive_appointment_deposit_for_salon(uuid,uuid,uuid,text,text)'::regprocedure) into v_def;
 v_def:=replace(v_def,
  'if length(trim(coalesce(p_reason,''''))) < 8 then raise exception ''reason_required''; end if;',
  'if length(trim(coalesce(p_reason,''''))) < 8 then raise exception ''reason_required''; end if;
  if public.setting_int_for_salon(p_salon,''deposit_waiver_enabled'',1)<>1 then raise exception ''waiver_policy_disabled''; end if;
  if coalesce(p_policy,''manager_discretion'') not in (''manager_discretion'',''loyalty_reward'',''service_recovery'') then raise exception ''invalid_waiver_policy''; end if;
  if p_policy=''loyalty_reward'' and (select count(*) from public.appointments x where x.salon_id=p_salon and x.customer_id=a.customer_id and x.status=''completed'') < public.setting_int_for_salon(p_salon,''deposit_waiver_loyalty_min_visits'',5) then raise exception ''waiver_policy_not_met''; end if;
  if p_policy=''service_recovery'' and not exists(select 1 from public.appointment_reviews r where r.salon_id=p_salon and r.customer_id=a.customer_id and r.status=''published'' and r.rating<=2 and r.created_at>=now()-interval ''90 days'') then raise exception ''waiver_policy_not_met''; end if;');
 execute v_def;
end $$;
commit;