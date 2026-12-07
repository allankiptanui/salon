-- Calculate waiting positions for a queue page in one database round trip.
-- The function is callable only by the trusted server-side service role.
create or replace function public.get_walkin_queue_positions(
  p_salon uuid,
  p_queue_entry_ids uuid[]
)
returns table(queue_entry_id uuid, queue_position bigint)
language sql
stable
security definer
set search_path = public
as $$
  select target.id as queue_entry_id,
         count(prior.id)::bigint as queue_position
  from public.walk_in_queue_entries as target
  join public.walk_in_queue_entries as prior
    on prior.salon_id = target.salon_id
   and prior.branch_id = target.branch_id
   and prior.queue_date = target.queue_date
   and prior.status = 'waiting'
   and prior.queue_number <= target.queue_number
  where target.salon_id = p_salon
    and target.id = any(coalesce(p_queue_entry_ids, array[]::uuid[]))
    and target.status = 'waiting'
  group by target.id;
$$;

comment on function public.get_walkin_queue_positions(uuid, uuid[])
  is 'Returns exact branch/day waiting positions for a page of queue entries in one database round trip.';

revoke all on function public.get_walkin_queue_positions(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.get_walkin_queue_positions(uuid, uuid[]) to service_role;
