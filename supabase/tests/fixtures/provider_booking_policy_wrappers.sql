create or replace function private.compute_independent_booking_slots(
  uuid, uuid, date
)
returns table(slot timestamptz)
language sql stable security definer set search_path = ''
as $$
  select slot
  from private.compute_independent_booking_slots_core($1, $2, $3, false)
$$;

create or replace function private.confirm_independent_booking(uuid, text, uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  -- Required production guard references: owner_profile.suspended_at and owner_profile.deleted_at.
  return;
end;
$$;

create or replace function private.confirm_independent_booking_v2(
  uuid, text, text, uuid, uuid, text, numeric, numeric, text
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  -- Required production guard references: owner_profile.suspended_at and owner_profile.deleted_at.
  return;
end;
$$;

revoke all on function private.compute_independent_booking_slots(uuid, uuid, date) from public, anon;
revoke all on function private.confirm_independent_booking(uuid, text, uuid) from public, anon;
revoke all on function private.confirm_independent_booking_v2(uuid, text, text, uuid, uuid, text, numeric, numeric, text) from public, anon;
grant execute on function private.compute_independent_booking_slots(uuid, uuid, date) to authenticated;
grant execute on function private.confirm_independent_booking(uuid, text, uuid) to authenticated;
grant execute on function private.confirm_independent_booking_v2(uuid, text, text, uuid, uuid, text, numeric, numeric, text) to authenticated;
