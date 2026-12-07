-- Keep manager request state and audit events in the same transaction.
begin;

create or replace function public.submit_manager_request_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_branch uuid,
  p_request_type text,
  p_priority text,
  p_title text,
  p_description text,
  p_incident_category text,
  p_incident_occurred_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_id uuid;
  v_request public.manager_requests%rowtype;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['manager']) then
    raise exception 'forbidden';
  end if;
  if p_request_type is null or p_request_type not in (
    'staffing','cross_branch_support','permanent_transfer','branch_resources',
    'policy_change','incident_escalation','service_improvement','pricing_concern','other'
  ) then raise exception 'invalid_request_type'; end if;
  if p_priority is null or p_priority not in ('low','normal','high','urgent') then
    raise exception 'invalid_priority';
  end if;
  if p_title is null or char_length(trim(p_title)) not between 3 and 160 then
    raise exception 'invalid_title';
  end if;
  if p_description is null or char_length(trim(p_description)) not between 1 and 5000 then
    raise exception 'invalid_description';
  end if;
  if not exists (
    select 1 from public.salon_branch_assignments a
    where a.salon_id=p_salon and a.user_id=p_actor and a.branch_id=p_branch and a.active
  ) then raise exception 'branch_forbidden'; end if;
  if not exists(select 1 from public.salon_branches where id=p_branch and salon_id=p_salon and active) then
    raise exception 'invalid_branch';
  end if;
  if p_request_type='incident_escalation' and (
    p_incident_category is null or p_incident_category not in (
      'customer_safety','staff_safety','property_damage','cash_discrepancy',
      'service_quality','data_privacy','system_outage','harassment','security','other'
    )
  ) then raise exception 'incident_category_required'; end if;

  insert into public.manager_requests(
    salon_id,origin_branch_id,submitted_by,request_type,priority,title,description,
    incident_category,incident_occurred_at
  ) values (
    p_salon,p_branch,p_actor,p_request_type,p_priority,trim(p_title),trim(p_description),
    case when p_request_type='incident_escalation' then p_incident_category else null end,
    case when p_request_type='incident_escalation' then p_incident_occurred_at else null end
  ) returning * into v_request;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(
    p_actor,p_salon,'manager_request.submit','manager_request',v_request.id::text,
    jsonb_build_object('request_type',p_request_type,'priority',p_priority,
      'branch_id',p_branch,'incident_category',v_request.incident_category)
  );

  insert into public.notifications(user_id,salon_id,title,body)
  select m.user_id,p_salon,
    case when p_request_type='incident_escalation' then 'New incident escalation' else 'New manager request' end,
    case when p_request_type='incident_escalation'
      then 'A branch manager submitted an incident escalation for admin triage.'
      else 'A branch manager submitted an operational request for admin review.'
    end
  from public.salon_memberships m
  where m.salon_id=p_salon and m.active and m.role in ('admin','owner');

  return jsonb_build_object(
    'id',v_request.id,'status',v_request.status,'created_at',v_request.created_at
  );
end;
$function$;

create or replace function public.update_manager_request_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_request uuid,
  p_expected_updated_at timestamptz,
  p_update_status boolean,
  p_status text,
  p_update_response boolean,
  p_response text,
  p_update_assignee boolean,
  p_assigned_admin uuid,
  p_update_resolution boolean,
  p_resolution_summary text
) returns jsonb
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_before public.manager_requests%rowtype;
  v_after public.manager_requests%rowtype;
  v_status text;
  v_resolution text;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['admin','owner']) then
    raise exception 'forbidden';
  end if;

  select * into v_before from public.manager_requests
  where id=p_request and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_before.updated_at is distinct from p_expected_updated_at then
    raise exception 'concurrent_update';
  end if;

  if p_update_status and (
    p_status is null or p_status not in (
      'submitted','under_review','awaiting_information','approved','rejected','in_progress','completed'
    )
  ) then raise exception 'invalid_status'; end if;

  if p_update_resolution and v_before.request_type<>'incident_escalation' then
    raise exception 'not_an_incident';
  end if;

  if p_update_assignee and p_assigned_admin is not null and not exists(
    select 1 from public.salon_memberships m
    where m.salon_id=p_salon and m.user_id=p_assigned_admin
      and m.active and m.role in ('admin','owner')
  ) then raise exception 'invalid_assignee'; end if;

  v_status:=case when p_update_status then p_status else v_before.status end;
  v_resolution:=case when p_update_resolution then nullif(trim(coalesce(p_resolution_summary,'')),'')
    else v_before.resolution_summary end;

  if v_before.request_type='incident_escalation' and v_status='completed'
     and (v_resolution is null or char_length(v_resolution)>3000) then
    raise exception 'resolution_required';
  end if;

  update public.manager_requests
  set status=v_status,
      response=case when p_update_response then nullif(trim(coalesce(p_response,'')),'') else response end,
      assigned_admin_id=case when p_update_assignee then p_assigned_admin else assigned_admin_id end,
      resolution_summary=case when p_update_resolution then v_resolution else resolution_summary end,
      resolved_at=case
        when p_update_status and v_status='completed' and v_before.status<>'completed' then now()
        when p_update_status and v_status<>'completed' then null
        else resolved_at
      end,
      closed_by=case
        when p_update_status and v_status='completed' and v_before.status<>'completed' then p_actor
        when p_update_status and v_status<>'completed' then null
        else closed_by
      end,
      updated_at=now()
  where id=p_request and salon_id=p_salon
  returning * into v_after;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(
    p_actor,p_salon,'manager_request.update','manager_request',v_after.id::text,
    jsonb_build_object('before',to_jsonb(v_before),'after',to_jsonb(v_after))
  );

  insert into public.notifications(user_id,salon_id,title,body)
  values(
    v_after.submitted_by,p_salon,
    case when v_after.request_type='incident_escalation' then 'Incident update' else 'Manager request update' end,
    case when v_after.status='completed' and v_after.request_type='incident_escalation'
      then 'Your incident report has been marked resolved.'
      else 'An administrator updated your request. Open the requests page for details.'
    end
  );

  if p_update_assignee and p_assigned_admin is not null
     and p_assigned_admin is distinct from v_before.assigned_admin_id then
    insert into public.notifications(user_id,salon_id,title,body)
    values(p_assigned_admin,p_salon,'Incident/request assigned to you',
      'A manager request has been assigned to you for review.');
  end if;

  return jsonb_build_object(
    'id',v_after.id,'status',v_after.status,'response',v_after.response,
    'assigned_admin_id',v_after.assigned_admin_id,
    'resolution_summary',v_after.resolution_summary,
    'resolved_at',v_after.resolved_at,'closed_by',v_after.closed_by,
    'updated_at',v_after.updated_at
  );
end;
$function$;

revoke all on function public.submit_manager_request_for_salon(uuid,uuid,uuid,text,text,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.submit_manager_request_for_salon(uuid,uuid,uuid,text,text,text,text,text,timestamptz) to service_role;
revoke all on function public.update_manager_request_for_salon(uuid,uuid,uuid,timestamptz,boolean,text,boolean,text,boolean,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.update_manager_request_for_salon(uuid,uuid,uuid,timestamptz,boolean,text,boolean,text,boolean,uuid,boolean,text) to service_role;

commit;
