-- READ-ONLY Phase 2 reconciliation audit.
-- Run this in Supabase SQL Editor BEFORE applying 0013/0014.
-- It does not create, alter, update or delete database objects or records.

select
  current_database() as database_name,
  current_user as executing_role,
  now() as inspected_at,
  to_regclass('supabase_migrations.schema_migrations') is not null as migration_history_table_exists;

-- 1. Required/optional Phase 2 objects and columns.
select object_name, to_regclass(format('public.%I', object_name)) is not null as exists
from (values
  ('salon_payments'),
  ('mpesa_callback_inbox'),
  ('appointments_payment_hold'),
  ('mpesa_callback_inbox_id_seq')
) as objects(object_name);

select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema='public'
  and table_name in ('salon_payments','mpesa_callback_inbox','appointments')
  and (
    table_name <> 'appointments'
    or column_name in ('id','salon_id','branch_id','customer_id','staff_id','price','status','payment_status','payment_hold_expires_at')
  )
order by table_name, ordinal_position;

-- 2. Constraints and indexes currently present.
select c.relname as table_name, con.conname as constraint_name,
       con.contype as constraint_type, pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class c on c.oid=con.conrelid
join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public'
  and c.relname in ('salon_payments','mpesa_callback_inbox','appointments')
order by c.relname, con.conname;

select tablename, indexname, indexdef
from pg_indexes
where schemaname='public'
  and tablename in ('salon_payments','mpesa_callback_inbox','appointments')
order by tablename, indexname;

-- 3. RLS state and policies.
select object_name, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from (values ('salon_payments'),('mpesa_callback_inbox'),('appointments')) as v(object_name)
left join pg_class c on c.oid=to_regclass(format('public.%I',v.object_name));

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname='public'
  and tablename in ('salon_payments','mpesa_callback_inbox','appointments')
order by tablename, policyname;

-- 4. Effective table privileges. NULL means the table does not exist.
select objects.object_name, roles.role_name,
  case when to_regclass(format('public.%I',objects.object_name)) is null then null
       else has_table_privilege(roles.role_name,to_regclass(format('public.%I',objects.object_name)),'SELECT') end as can_select,
  case when to_regclass(format('public.%I',objects.object_name)) is null then null
       else has_table_privilege(roles.role_name,to_regclass(format('public.%I',objects.object_name)),'INSERT') end as can_insert,
  case when to_regclass(format('public.%I',objects.object_name)) is null then null
       else has_table_privilege(roles.role_name,to_regclass(format('public.%I',objects.object_name)),'UPDATE') end as can_update,
  case when to_regclass(format('public.%I',objects.object_name)) is null then null
       else has_table_privilege(roles.role_name,to_regclass(format('public.%I',objects.object_name)),'DELETE') end as can_delete
from (values ('salon_payments'),('mpesa_callback_inbox')) as objects(object_name)
cross join (values ('anon'),('authenticated'),('service_role')) as roles(role_name)
order by objects.object_name, roles.role_name;

-- 5. Payment RPC presence, SECURITY DEFINER and effective execute grants.
with expected(signature) as (values
  ('public.create_mpesa_payment_for_salon(uuid,uuid,uuid,text,integer,text)'),
  ('public.record_mpesa_stk_request(uuid,text,text)'),
  ('public.fail_mpesa_payment(uuid,text)'),
  ('public.process_mpesa_callback(text,text,integer,text,text,numeric,text,jsonb)'),
  ('public.store_mpesa_callback_for_later(text,text,jsonb)'),
  ('public.replay_pending_mpesa_callback(text,text)'),
  ('public.record_salon_balance_payment(uuid,uuid,uuid,text,text,text)'),
  ('public.record_salon_payment_refund(uuid,uuid,uuid,text,text)'),
  ('public.expire_unpaid_appointment_holds(uuid,uuid)'),
  ('public.manage_appointment_payment_hold()')
)
select e.signature, p.oid is not null as exists,
       p.prosecdef as security_definer,
       p.proconfig as function_settings,
       case when p.oid is null then null else has_function_privilege('service_role',p.oid,'EXECUTE') end as service_role_can_execute,
       case when p.oid is null then null else has_function_privilege('authenticated',p.oid,'EXECUTE') end as authenticated_can_execute,
       case when p.oid is null then null else has_function_privilege('anon',p.oid,'EXECUTE') end as anon_can_execute
from expected e
left join pg_proc p on p.oid=to_regprocedure(e.signature)
order by e.signature;

-- 6. Hold trigger and callback inbox identity sequence.
select t.tgname, pg_get_triggerdef(t.oid) as trigger_definition
from pg_trigger t
where t.tgrelid=to_regclass('public.appointments')
  and not t.tgisinternal
  and t.tgname='appointments_payment_hold';

select schemaname, sequencename, data_type
from pg_sequences
where schemaname='public' and sequencename='mpesa_callback_inbox_id_seq';

select
  case when to_regclass('public.mpesa_callback_inbox_id_seq') is null then null
       else has_sequence_privilege('service_role','public.mpesa_callback_inbox_id_seq','USAGE') end as service_role_sequence_usage,
  case when to_regclass('public.mpesa_callback_inbox_id_seq') is null then null
       else has_sequence_privilege('anon','public.mpesa_callback_inbox_id_seq','USAGE') end as anon_sequence_usage,
  case when to_regclass('public.mpesa_callback_inbox_id_seq') is null then null
       else has_sequence_privilege('authenticated','public.mpesa_callback_inbox_id_seq','USAGE') end as authenticated_sequence_usage;
