import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/20261219203551_independent_booking_cancellation_rescheduling_v1.sql', 'utf8');
const customer = readFileSync('components/independent-customer-bookings.tsx', 'utf8');
const provider = readFileSync('components/independent-provider-bookings.tsx', 'utf8');
const notificationFix = readFileSync('supabase/migrations/20261219203910_notify_provider_customer_pending_reschedule_v1.sql', 'utf8');
const lockOrderFix = readFileSync('supabase/migrations/20261219203929_independent_reschedule_request_lock_order_v1.sql', 'utf8');
const timezoneRead = readFileSync('supabase/migrations/20261219203819_independent_customer_booking_professional_timezone_v1.sql', 'utf8');
const invokerWrappers = readFileSync('supabase/migrations/20261219204238_independent_reschedule_read_rpc_invoker_wrappers_v1.sql', 'utf8');

describe('independent booking cancellation and rescheduling', () => {
  it('enforces cancellation notice in the database with the documented 24-hour fallback', () => {
    expect(migration).toContain('coalesce(p.cancellation_notice_hours,24)');
    expect(migration).toContain('customer_cancellation_cutoff_passed');
    expect(migration).toContain("v_appointment.status not in ('pending','confirmed')");
    expect(customer).toContain('row.cancellation_notice_hours*3600000');
    expect(customer).toContain('Online cancellation closed');
    expect(customer).toContain('customer_cancellation_cutoff_passed');
  });

  it('enforces the customer reschedule cutoff and one self-service change per booking', () => {
    expect(migration).toContain('coalesce(p.reschedule_notice_hours,24)');
    expect(migration).toContain('customer_reschedule_cutoff_passed');
    expect(migration).toContain('customer_reschedule_limit_reached');
    expect(migration).toContain("'booking.customer_rescheduled','booking.reschedule_requested'");
    expect(customer).toContain("db.rpc('request_independent_booking_reschedule'");
    expect(customer).toContain('one request per booking');
  });

  it('moves pending bookings atomically and keeps confirmed bookings unchanged until provider acceptance', () => {
    expect(migration).toContain("if v_appointment.status='pending' then");
    expect(migration).toContain("v_appointment.status<>'confirmed'");
    expect(migration).toContain("now()+interval '24 hours'");
    expect(migration).toContain('old_starts_at');
    expect(migration).toContain('proposed_starts_at');
    expect(migration).toContain('private.create_independent_booking_slot_hold');
    expect(migration).toContain("set status='claimed'");
    expect(migration).toContain('reschedule_request_already_pending');
  });

  it('requires provider authorization and reason for provider-initiated changes', () => {
    expect(migration).toContain('private.provider_account_can_manage_professionals(v_appointment.provider_account_id)');
    expect(migration).toContain('reschedule_reason_required');
    expect(migration).toContain('private.compute_independent_booking_slots_core');
    expect(provider).toContain("db.rpc('provider_reschedule_independent_booking'");
    expect(provider).toContain('localDateTimeToUtc(rescheduleStart,timezone)');
    expect(provider).toContain('rescheduleReason.trim().length<5');
  });

  it('requires provider approval for confirmed customer requests and supports decline reasons', () => {
    expect(migration).toContain('private.respond_independent_booking_reschedule');
    expect(migration).toContain('reschedule_decline_reason_required');
    expect(migration).toContain('original');
    expect(provider).toContain("db.rpc('respond_independent_booking_reschedule'");
    expect(provider).toContain('Customer reschedule requests');
    expect(provider).toContain('Confirm decline');
  });

  it('keeps reschedule requests private and sends lifecycle events through the existing outbox', () => {
    expect(migration).toContain('enable row level security');
    expect(migration).toContain('revoke all on public.independent_booking_reschedule_requests from public, anon, authenticated');
    expect(migration).toContain('booking.reschedule_requested');
    expect(migration).toContain('booking.reschedule_accepted');
    expect(migration).toContain('booking.reschedule_declined');
    expect(migration).toContain('booking.provider_rescheduled');
    expect(migration).toContain('independent_notification_delivery_jobs');
    expect(notificationFix).toContain("'booking.customer_rescheduled') then v_provider_message:=true");
    expect(notificationFix).toContain('moved the pending %s booking');
    expect(lockOrderFix).toContain('appointment, hold, request');
    expect(lockOrderFix.indexOf('where id=v_request.independent_appointment_id for update')).toBeLessThan(lockOrderFix.indexOf('where id=v_request.slot_hold_id for update'));
    expect(lockOrderFix.indexOf('where id=v_request.slot_hold_id for update')).toBeLessThan(lockOrderFix.indexOf('where id=p_request_id for update'));
    expect(timezoneRead).toContain('pp.timezone as professional_timezone');
    expect(customer).toContain('dateLabel(row.starts_at,row.professional_timezone)');
    expect(invokerWrappers).toContain('security invoker');
    expect(invokerWrappers).toContain('private.get_independent_provider_reschedule_requests');
    expect(invokerWrappers).toContain('private.get_my_independent_booking_reschedule_requests');
  });
});
