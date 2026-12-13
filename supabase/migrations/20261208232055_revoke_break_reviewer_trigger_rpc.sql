-- Trigger functions are not application RPC endpoints.
revoke all on function public.enforce_staff_break_correction_reviewer_order()
  from public, anon, authenticated;
