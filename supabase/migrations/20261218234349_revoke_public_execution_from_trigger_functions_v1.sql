-- Trigger functions are invoked by PostgreSQL trigger execution, not through PostgREST RPC.
-- Remove inherited PUBLIC and role-specific execution grants while preserving trigger attachments.
revoke all on function public.create_salon_branch_provider_location() from public, anon, authenticated;
revoke all on function public.ensure_salon_provider_account() from public, anon, authenticated;
revoke all on function public.provider_account_membership_guard() from public, anon, authenticated;
revoke all on function public.provider_location_guard() from public, anon, authenticated;
revoke all on function public.provider_service_area_guard() from public, anon, authenticated;
revoke all on function public.subscription_invoice_guard() from public, anon, authenticated;
revoke all on function public.subscription_invoice_line_draft_guard() from public, anon, authenticated;
revoke all on function public.subscription_payment_invoice_guard() from public, anon, authenticated;
revoke all on function public.subscription_validate_provider_plan() from public, anon, authenticated;
