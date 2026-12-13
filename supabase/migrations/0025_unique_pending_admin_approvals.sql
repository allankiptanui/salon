-- 0025: prevent duplicate pending approvals for the same action and target.
begin;
create unique index if not exists admin_approval_pending_target_unique
on public.admin_approval_requests(salon_id,action_type,target_type,target_id)
where status='pending';
commit;
