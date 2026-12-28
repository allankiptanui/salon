-- 0050: configurable membership tiers derived from lifetime earned points.
begin;
insert into public.salon_settings(salon_id,key,value)
select id,'loyalty_silver_points','500' from public.salons on conflict(salon_id,key) do nothing;
insert into public.salon_settings(salon_id,key,value)
select id,'loyalty_gold_points','1500' from public.salons on conflict(salon_id,key) do nothing;
insert into public.salon_settings(salon_id,key,value)
select id,'loyalty_platinum_points','5000' from public.salons on conflict(salon_id,key) do nothing;

do $$
declare v_def text;
begin
 select pg_get_functiondef('public.award_customer_loyalty_and_referral()'::regprocedure) into v_def;
 v_def:=regexp_replace(v_def,'return new;',
  'update public.customer_loyalty_accounts set tier=case
   when lifetime_points>=public.setting_int_for_salon(new.salon_id,''loyalty_platinum_points'',5000) then ''platinum''
   when lifetime_points>=public.setting_int_for_salon(new.salon_id,''loyalty_gold_points'',1500) then ''gold''
   when lifetime_points>=public.setting_int_for_salon(new.salon_id,''loyalty_silver_points'',500) then ''silver''
   else ''member'' end,updated_at=now()
   where salon_id=new.salon_id and customer_id in (new.customer_id,v_ref.referrer_id);
  return new;','i');
 execute v_def;
end $$;
commit;