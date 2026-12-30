-- Applied after the production platform-owner/capability migrations.
-- The synthetic admin actor is also the sole platform owner for this isolated DB.
insert into private.platform_owner_principal(singleton,user_id)
values(true,'00000000-0000-0000-0000-000000000199');

-- Supabase's production ACL permits authenticated users to read their own
-- appointment events; row visibility remains constrained by the migration's RLS policy.
grant select on public.independent_appointment_events to authenticated,service_role;
grant select on public.independent_appointments to service_role;
