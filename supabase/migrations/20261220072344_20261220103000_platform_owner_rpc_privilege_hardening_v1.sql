-- Ensure privileged worker credentials do not receive the owner identity predicate.
revoke all on function public.is_platform_owner() from public, anon, service_role;
grant execute on function public.is_platform_owner() to authenticated;
