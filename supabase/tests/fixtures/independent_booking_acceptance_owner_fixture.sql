-- Applied after the production platform-owner/capability migrations.
-- The synthetic admin actor is also the sole platform owner for this isolated DB.
insert into private.platform_owner_principal(singleton,user_id)
values(true,'00000000-0000-0000-0000-000000000199');
