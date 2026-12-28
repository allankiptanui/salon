do $assert_concurrent_inventory_primitives$
declare v_updates bigint; v_idempotency_rows integer;
begin
 select updates into v_updates from public.inventory_ci_concurrency_probe where id=1;
 if v_updates<>800 then
   raise exception 'inventory_concurrent_row_update_count_invalid: expected 800 got %',v_updates;
 end if;
 select count(*) into v_idempotency_rows from public.inventory_idempotency
 where salon_id='10000000-0000-4000-8000-000000000001'
   and actor_id='60000000-0000-4000-8000-000000000001'
   and operation='concurrency_stress_probe'
   and idempotency_key='ci-concurrent-identical-key-0001';
 if v_idempotency_rows<>1 then
   raise exception 'inventory_concurrent_idempotency_unique_winner_invalid: %',v_idempotency_rows;
 end if;
end
$assert_concurrent_inventory_primitives$;
