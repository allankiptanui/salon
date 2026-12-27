do $$
declare d text;
begin
 if to_regprocedure('public.inventory_request_adjustment_v1(uuid,uuid,text,jsonb,text)') is null
 or to_regprocedure('public.inventory_review_adjustment_v1(uuid,uuid,text,text)') is null then
 raise exception 'inventory_adjustment_rpc_missing'; end if;
 select pg_get_functiondef('private.inventory_request_adjustment_v1(uuid,uuid,text,jsonb,text)'::regprocedure) into d;
 if position('request_adjustment' in d)=0 or position('inventory_idempotency' in d)=0
 or position('inventory_movement_lines' in d)=0 then raise exception 'inventory_adjustment_request_guards_missing'; end if;
 select pg_get_functiondef('private.inventory_review_adjustment_v1(uuid,uuid,text,text)'::regprocedure) into d;
 if position('approve_adjustment' in d)=0 or position('inventory_can_approve_v1' in d)=0
 or position('inventory_self_approval_forbidden' in d)=0 or position('inventory_control_events' in d)=0
 then raise exception 'inventory_adjustment_review_guards_missing'; end if;
end $$;