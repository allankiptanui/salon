-- Structural acceptance checks for wrong-item ownership acceptance.
-- These checks are intentionally not a substitute for PostgreSQL execution.
do $$
declare
  v_sql text;
begin
  select pg_get_constraintdef(oid) into v_sql
  from pg_constraint
  where conrelid='public.inventory_authorization_policies'::regclass
    and conname='inventory_authorization_policies_capability_check';
  if v_sql is null or position('approve_wrong_item_acceptance' in v_sql)=0 then
    raise exception 'wrong-item acceptance capability missing from authorization constraint';
  end if;

  if to_regprocedure('private.inventory_submit_wrong_item_acceptance_v1(uuid,uuid,text,date,bigint,text,text)') is null then
    raise exception 'wrong-item acceptance submission RPC missing';
  end if;
  if to_regprocedure('private.inventory_review_wrong_item_acceptance_v1(uuid,uuid,text,uuid,uuid,text)') is null then
    raise exception 'wrong-item acceptance review RPC missing';
  end if;

  select pg_get_functiondef(to_regprocedure(
    'private.inventory_review_wrong_item_acceptance_v1(uuid,uuid,text,uuid,uuid,text)'
  )) into v_sql;
  if position('inventory_can_approve_v1' in v_sql)=0
     or position('invoice_unit_cost_minor' in v_sql)=0
     or position('recalled_at' in v_sql)=0
     or position('expires_on' in v_sql)=0
     or position('inventory_branch_costing' in v_sql)=0
     or position('inventory_price_history' in v_sql)=0
     or position('release_quarantine' in v_sql)=0 then
    raise exception 'wrong-item acceptance review is missing an approval, evidence, batch, cost or ledger control';
  end if;
end $$;
