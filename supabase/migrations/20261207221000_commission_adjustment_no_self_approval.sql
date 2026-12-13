begin;
alter table public.staff_commission_adjustments
  drop constraint if exists commission_adjustment_no_self_approval;
alter table public.staff_commission_adjustments
  add constraint commission_adjustment_no_self_approval
  check (approved_by is null or approved_by<>created_by);
commit;
