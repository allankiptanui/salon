-- Targeted FK indexes for independent marketplace booking, privacy and operations paths.
create index if not exists independent_appointments_customer_destination_id_idx
  on public.independent_appointments (customer_destination_id);
create index if not exists independent_booking_destinations_customer_id_idx
  on private.independent_booking_destinations (customer_id);
create index if not exists independent_booking_destinations_provider_account_id_idx
  on private.independent_booking_destinations (provider_account_id);
create index if not exists independent_booking_destinations_region_id_idx
  on private.independent_booking_destinations (region_id);
create index if not exists independent_appointment_reviews_moderated_by_idx
  on public.independent_appointment_reviews (moderated_by);
create index if not exists independent_appointment_reviews_provider_account_id_idx
  on public.independent_appointment_reviews (provider_account_id);
create index if not exists independent_provider_settlements_appointment_id_idx
  on public.independent_provider_settlements (appointment_id);
create index if not exists independent_provider_settlements_created_by_idx
  on public.independent_provider_settlements (created_by);
create index if not exists independent_notification_delivery_jobs_provider_account_id_idx
  on public.independent_notification_delivery_jobs (provider_account_id);
