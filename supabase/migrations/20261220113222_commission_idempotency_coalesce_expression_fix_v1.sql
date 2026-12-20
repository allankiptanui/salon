do $migration$
declare v_definition text;
begin
  select pg_catalog.pg_get_functiondef(
    'public.record_staff_commission_adjustment_for_salon(uuid,uuid,uuid,integer,text,text,text)'::pg_catalog.regprocedure
  ) into v_definition;
  v_definition := pg_catalog.replace(v_definition, 'pg_catalog.coalesce', 'coalesce');
  execute v_definition;

  select pg_catalog.pg_get_functiondef(
    'public.record_staff_commission_payout_for_salon(uuid,uuid,uuid,uuid,text,text,text)'::pg_catalog.regprocedure
  ) into v_definition;
  v_definition := pg_catalog.replace(v_definition, 'pg_catalog.coalesce', 'coalesce');
  execute v_definition;
end;
$migration$;
