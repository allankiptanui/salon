-- Deterministic public discovery ranking without changing the RPC result contract.
-- Private mobile-base coordinates are deliberately excluded from ranking to avoid
-- leaking their location through repeated proximity queries.
do $migration$
declare
  v_definition text;
  v_old text := 'order by e.professional_name,e.service_name,e.service_id';
  v_new text := $ranking$
order by
    case
      when nullif(lower(btrim(p_query)), '') is null then 0
      when lower(e.service_name)=lower(btrim(p_query)) then 100
      when lower(e.professional_name)=lower(btrim(p_query)) then 95
      when lower(e.service_name) like lower(btrim(p_query))||'%' then 85
      when lower(e.professional_name) like lower(btrim(p_query))||'%' then 80
      when lower(coalesce(e.service_category,''))=lower(btrim(p_query)) then 75
      when lower(e.service_name) like '%'||lower(btrim(p_query))||'%' then 70
      when lower(e.professional_name) like '%'||lower(btrim(p_query))||'%' then 65
      when lower(coalesce(e.headline,'')) like '%'||lower(btrim(p_query))||'%' then 45
      when lower(coalesce(e.service_category,'')) like '%'||lower(btrim(p_query))||'%' then 40
      when lower(coalesce(e.bio,'')) like '%'||lower(btrim(p_query))||'%' then 20
      else 0
    end desc,
    case when p_latitude is null then null::double precision else (
      select min(extensions.st_distance(
        pl.geog,
        extensions.st_setsrid(extensions.st_makepoint(p_longitude,p_latitude),4326)::extensions.geography
      ))
      from public.provider_locations pl
      where pl.provider_account_id=e.provider_account_id
        and pl.active and pl.is_public
        and pl.location_type in ('independent_studio','meeting_point')
        and pl.geog is not null
    ) end asc nulls last,
    e.years_experience desc nulls last,
    e.service_id
  $ranking$;
begin
  v_definition := pg_get_functiondef(
    'private.search_independent_marketplace_nearby(text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer)'::regprocedure
  );
  if position(v_old in v_definition)=0 then
    raise exception 'expected_marketplace_order_clause_not_found';
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end
$migration$;
