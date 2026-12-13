-- Cache request-scoped auth.uid() values once per statement in existing RLS policies.
-- This preserves each policy's predicates and only changes function evaluation strategy.
begin;

alter policy "read appointments in own salon relationship" on public.appointments
using (
  ((customer_id = (select auth.uid())) and exists (
    select 1 from public.salon_customers c
    where c.salon_id = appointments.salon_id
      and c.customer_id = (select auth.uid()) and c.active
  ))
  or ((staff_id = (select auth.uid())) and exists (
    select 1 from public.salon_memberships m
    where m.salon_id = appointments.salon_id
      and m.user_id = (select auth.uid()) and m.active
  ))
  or exists (
    select 1 from public.salon_memberships m
    where m.salon_id = appointments.salon_id
      and m.user_id = (select auth.uid()) and m.active
      and m.role = any (array['owner'::text, 'admin'::text, 'manager'::text])
  )
);

alter policy "read own notifications in active salon" on public.notifications
using (
  user_id = (select auth.uid())
  and (
    exists (
      select 1 from public.salon_memberships m
      where m.salon_id = notifications.salon_id
        and m.user_id = (select auth.uid()) and m.active
    )
    or exists (
      select 1 from public.salon_customers c
      where c.salon_id = notifications.salon_id
        and c.customer_id = (select auth.uid()) and c.active
    )
  )
);

alter policy "read own profile" on public.profiles
using ((select auth.uid()) = id);

alter policy "read branches in my salons" on public.salon_branches
using (
  exists (
    select 1 from public.salon_memberships m
    where m.salon_id = salon_branches.salon_id
      and m.user_id = (select auth.uid()) and m.active
  )
  or exists (
    select 1 from public.salon_customers c
    where c.salon_id = salon_branches.salon_id
      and c.customer_id = (select auth.uid()) and c.active
  )
);

alter policy "read own salon customer links" on public.salon_customers
using (customer_id = (select auth.uid()));

alter policy "read own salon memberships" on public.salon_memberships
using (user_id = (select auth.uid()));

alter policy "active salon relationships read services" on public.salon_services
using (
  active and deleted_at is null
  and (
    exists (
      select 1 from public.salon_memberships m
      where m.salon_id = salon_services.salon_id
        and m.user_id = (select auth.uid()) and m.active
    )
    or exists (
      select 1 from public.salon_customers c
      where c.salon_id = salon_services.salon_id
        and c.customer_id = (select auth.uid()) and c.active
    )
  )
);

alter policy "read salons I belong to" on public.salons
using (
  exists (
    select 1 from public.salon_memberships m
    where m.salon_id = salons.id
      and m.user_id = (select auth.uid()) and m.active
  )
  or exists (
    select 1 from public.salon_customers c
    where c.salon_id = salons.id
      and c.customer_id = (select auth.uid()) and c.active
  )
);

alter policy "salon relationship reads staff hours" on public.staff_hours
using (
  exists (
    select 1 from public.salon_memberships m
    where m.salon_id = staff_hours.salon_id
      and m.user_id = (select auth.uid()) and m.active
  )
  or exists (
    select 1 from public.salon_customers c
    where c.salon_id = staff_hours.salon_id
      and c.customer_id = (select auth.uid()) and c.active
  )
);

alter policy "salon relationship reads staff profiles" on public.staff_profiles
using (
  exists (
    select 1 from public.salon_memberships m
    where m.salon_id = staff_profiles.salon_id
      and m.user_id = (select auth.uid()) and m.active
  )
  or exists (
    select 1 from public.salon_customers c
    where c.salon_id = staff_profiles.salon_id
      and c.customer_id = (select auth.uid()) and c.active
  )
);

alter policy "salon relationship reads staff services" on public.staff_services
using (
  exists (
    select 1 from public.salon_memberships m
    where m.salon_id = staff_services.salon_id
      and m.user_id = (select auth.uid()) and m.active
  )
  or exists (
    select 1 from public.salon_customers c
    where c.salon_id = staff_services.salon_id
      and c.customer_id = (select auth.uid()) and c.active
  )
);

commit;
