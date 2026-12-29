#!/usr/bin/env bash
set -euo pipefail

PSQL=(psql --host localhost --username postgres --dbname postgres --no-psqlrc --set ON_ERROR_STOP=1)

# Hold the first insert long enough for the second session to contend on the
# same advisory transaction lock after both callers have started.
"${PSQL[@]}" <<'SQL'
create function public.delay_workforce_schedule_insert_for_test()
returns trigger
language plpgsql
as $function$
begin
  if new.weekday = 4 and new.start_time = time '08:00' then
    perform pg_sleep(2);
  end if;
  return new;
end;
$function$;

create trigger delay_workforce_schedule_insert_for_test
before insert on public.workforce_schedules
for each row execute function public.delay_workforce_schedule_insert_for_test();
SQL

"${PSQL[@]}" --tuples-only --no-align <<'SQL' > /tmp/workforce-schedule-concurrency-1.log 2>&1 &
set role service_role;
select public.manage_workforce_schedule_for_salon(
  '11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'create','concurrent-key-01','22222222-2222-4222-8222-222222222222',
  'aaaaaaaa-0000-4000-8000-000000000001',4,'08:00','09:00',null
);
SQL
pid_one=$!

"${PSQL[@]}" --tuples-only --no-align <<'SQL' > /tmp/workforce-schedule-concurrency-2.log 2>&1 &
set role service_role;
select public.manage_workforce_schedule_for_salon(
  '11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'create','concurrent-key-01','22222222-2222-4222-8222-222222222222',
  'aaaaaaaa-0000-4000-8000-000000000001',4,'08:00','09:00',null
);
SQL
pid_two=$!

wait "$pid_one"
wait "$pid_two"

id_one="$(grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' /tmp/workforce-schedule-concurrency-1.log | tail -n 1)"
id_two="$(grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' /tmp/workforce-schedule-concurrency-2.log | tail -n 1)"
test -n "$id_one"
test "$id_one" = "$id_two"

"${PSQL[@]}" <<'SQL'
do $assert$
declare
  v_schedule_count integer;
  v_operation_count integer;
  v_audit_count integer;
begin
  select count(*) into v_schedule_count
  from public.workforce_schedules
  where salon_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    and user_id='22222222-2222-4222-8222-222222222222'
    and weekday=4 and start_time='08:00' and end_time='09:00';

  select count(*) into v_operation_count
  from public.workforce_schedule_operations
  where salon_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    and actor_id='11111111-1111-4111-8111-111111111111'
    and idempotency_key='concurrent-key-01';

  select count(*) into v_audit_count
  from public.audit_logs
  where action='workforce.schedule_created'
    and meta->>'idempotency_key'='concurrent-key-01';

  if v_schedule_count <> 1 or v_operation_count <> 1 or v_audit_count <> 1 then
    raise exception 'concurrent_idempotency_failed: schedules %, operations %, audits %',
      v_schedule_count, v_operation_count, v_audit_count;
  end if;
end;
$assert$;
SQL

"${PSQL[@]}" <<'SQL'
drop trigger delay_workforce_schedule_insert_for_test on public.workforce_schedules;
drop function public.delay_workforce_schedule_insert_for_test();
SQL

echo "Concurrent idempotency acceptance passed: both callers received $id_one; one schedule, one operation and one audit row."
