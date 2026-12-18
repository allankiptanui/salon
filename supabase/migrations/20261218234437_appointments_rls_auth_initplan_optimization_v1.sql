-- Cache auth.uid() once per statement instead of re-evaluating it for every appointment row.
-- Preserve the existing authenticated-only SELECT policy and all membership predicates.
alter policy "read appointments in authorized salon scope"
on public.appointments
using (
  (
    customer_id = (select auth.uid())
    and exists (
      select 1 from public.salon_customers c
      where c.salon_id = appointments.salon_id
        and c.customer_id = (select auth.uid())
        and c.active
    )
  )
  or (
    staff_id = (select auth.uid())
    and exists (
      select 1 from public.salon_memberships m
      where m.salon_id = appointments.salon_id
        and m.user_id = (select auth.uid())
        and m.active
        and m.role = 'staff'
    )
  )
  or exists (
    select 1 from public.salon_memberships m
    where m.salon_id = appointments.salon_id
      and m.user_id = (select auth.uid())
      and m.active
      and m.role in ('owner','admin')
  )
  or public.can_read_salon_branch(salon_id, branch_id)
);
