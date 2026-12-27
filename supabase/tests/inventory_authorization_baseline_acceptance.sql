-- Structural acceptance for inventory authorization baseline.
-- Run only after the migration is applied in an isolated database.
do $$
declare
  v_count integer;
  v_definition text;
begin
  if to_regclass('public.inventory_authorization_policies') is null then
    raise exception 'inventory_authorization_policy_table_missing';
  end if;
  select count(*) into v_count from public.inventory_authorization_policies;
  if v_count < 22 then raise exception 'inventory_authorization_policy_defaults_missing'; end if;

  select pg_get_functiondef('private.has_inventory_capability_v1(uuid,uuid,text)'::regprocedure)
    into v_definition;
  if position('salon_branch_assignments' in v_definition)=0
     or position('suspended_at' in v_definition)=0
     or position('deleted_at' in v_definition)=0 then
    raise exception 'inventory_branch_or_account_guard_missing';
  end if;

  select pg_get_functiondef('private.inventory_can_approve_v1(uuid,uuid,text,uuid,bigint)'::regprocedure)
    into v_definition;
  if position('p_requester_id' in v_definition)=0
     or position('manager_approval_limit_minor' in v_definition)=0 then
    raise exception 'inventory_approval_gate_missing';
  end if;

  select pg_get_functiondef('private.inventory_owner_update_authorization_policy_v1(uuid,text,text[],bigint,boolean)'::regprocedure)
    into v_definition;
  if position('salon_owner_required' in v_definition)=0
     or position('inventory_control_events' in v_definition)=0 then
    raise exception 'inventory_owner_policy_audit_missing';
  end if;
end $$;
