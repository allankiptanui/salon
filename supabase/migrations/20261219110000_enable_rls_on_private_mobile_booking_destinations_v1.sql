-- Defense in depth for private mobile booking destinations.
-- No client table privileges or row policies are added: all reads/writes remain
-- behind the existing authorization-checking SECURITY DEFINER RPCs.
-- Do not FORCE ROW LEVEL SECURITY; the postgres-owned RPC executor must retain
-- its BYPASSRLS behavior after the rollback-only regression has passed.

alter table private.independent_booking_destinations
  enable row level security;
