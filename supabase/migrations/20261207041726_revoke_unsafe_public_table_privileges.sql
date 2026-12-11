-- Revoke unnecessary table-level capabilities from browser roles.
-- RLS does not protect TRUNCATE; browser roles must not be able to truncate
-- application tables or create triggers / foreign-key references on them.
begin;
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke truncate, trigger, references on tables from anon, authenticated;
commit;
