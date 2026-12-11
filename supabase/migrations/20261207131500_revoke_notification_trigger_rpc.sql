-- Trigger functions are invoked by PostgreSQL triggers; callers do not need direct EXECUTE.
-- Remove the default PUBLIC/anon/authenticated RPC exposure from this SECURITY DEFINER function.
revoke all on function public.enqueue_notification_delivery_jobs() from public, anon, authenticated;
