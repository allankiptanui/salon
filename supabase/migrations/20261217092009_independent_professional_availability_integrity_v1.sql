
alter table public.professional_availability_rules
 add constraint professional_availability_no_overlap
 exclude using gist (
  professional_profile_id with =,
  weekday with =,
  (int8range(extract(epoch from start_time)::bigint,extract(epoch from end_time)::bigint,'[)')) with &&
 ) where (active);

alter table public.professional_availability_exceptions
 add constraint professional_exception_hours_no_overlap
 exclude using gist (
  professional_profile_id with =,
  exception_date with =,
  (int8range(extract(epoch from start_time)::bigint,extract(epoch from end_time)::bigint,'[)')) with &&
 ) where (exception_type='custom_hours');

alter table public.professional_time_off
 add constraint professional_time_off_no_overlap
 exclude using gist (
  professional_profile_id with =,
  (tstzrange(starts_at,ends_at,'[)')) with &&
 ) where (status in ('pending','approved'));
