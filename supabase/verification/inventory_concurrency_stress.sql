-- One transaction per pgbench client iteration.
update public.inventory_ci_concurrency_probe
set updates=updates+1 where id=1;
insert into public.inventory_idempotency(
  salon_id,actor_id,operation,idempotency_key,request_sha256
) values(
  '10000000-0000-4000-8000-000000000001',
  '60000000-0000-4000-8000-000000000001',
  'concurrency_stress_probe',
  'ci-concurrent-identical-key-0001',
  decode(repeat('ab',32),'hex')
)
on conflict(salon_id,actor_id,operation,idempotency_key) do nothing;

-- pgbench supplies the transaction boundary for each concurrent client iteration.
