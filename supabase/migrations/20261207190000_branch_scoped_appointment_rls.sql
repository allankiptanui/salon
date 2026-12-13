-- Enforce branch-level appointment visibility in Postgres, not only in API routes.
-- Managers and receptionists can read appointments only in actively assigned branches.
-- Staff can read their own appointments; customers can read their own; admins/owners can read all.

create or replace function public.can_read_salon_branch(p_salon_id uuid, p_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.salon_memberships m
    join public.salon_branch_assignments ba
      on ba.salon_id = m.salon_id
     and ba.user_id = m.user_id
     and ba.active
    where m.salon_id = p_salon_id
      and m.user_id = auth.uid()
      and m.active
      and m.role in ('manager', 'receptionist')
      and ba.branch_id = p_branch_id
  );
$$;

revoke all on function public.can_read_salon_branch(uuid, uuid) from public, anon;
grant execute on function public.can_read_salon_branch(uuid, uuid) to authenticated;

drop policy if exists "read appointments in own salon relationship" on public.appointments;

create policy "read appointments in authorized salon scope"
on public.appointments
for select
to authenticated
using (
  (
    customer_id = auth.uid()
    and exists (
      select 1
      from public.salon_customers c
      where c.salon_id = appointments.salon_id
        and c.customer_id = auth.uid()
        and c.active
    )
  )
  or (
    staff_id = auth.uid()
    and exists (
      select 1
      from public.salon_memberships m
      where m.salon_id = appointments.salon_id
        and m.user_id = auth.uid()
        and m.active
        and m.role = 'staff'
    )
  )
  or exists (
    select 1
    from public.salon_memberships m
    where m.salon_id = appointments.salon_id
      and m.user_id = auth.uid()
      and m.active
      and m.role in ('owner', 'admin')
  )
  or public.can_read_salon_branch(appointments.salon_id, appointments.branch_id)
);
