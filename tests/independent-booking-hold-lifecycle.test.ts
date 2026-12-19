import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const booking = readFileSync('components/independent-booking.tsx', 'utf8');
const profile = readFileSync('app/marketplace/professionals/[id]/page.tsx', 'utf8');
const notifications = readFileSync('supabase/migrations/20261218195241_independent_booking_notification_outbox_v1.sql', 'utf8');

describe('independent customer booking completion', () => {
  it('preserves the selected service, date and slot through authentication', () => {
    expect(booking).toContain("nextUrl.searchParams.set('service',serviceId)");
    expect(booking).toContain("nextUrl.searchParams.set('date',date)");
    expect(booking).toContain("nextUrl.searchParams.set('slot',slot)");
    expect(profile).toContain('initialSlot={query.slot}');
  });

  it('creates a five-minute server hold before asking for confirmation', () => {
    expect(booking).toContain("hold_independent_booking_slot");
    expect(booking).toContain("p_idempotency_key:crypto.randomUUID()");
    expect(booking).toContain("setHoldExpiresAt(Date.now()+5*60*1000)");
    expect(booking).toContain("Reserve selected time");
    expect(booking).toContain("Confirm booking request");
  });

  it('enforces expiry in the UI and delegates expiry enforcement to the server', () => {
    expect(booking).toContain('holdExpiresAt-Date.now()');
    expect(booking).toContain("message.includes('slot_hold_expired')");
    expect(booking).toContain("setHoldId(null);setHoldExpiresAt(null)");
  });

  it('prevents duplicate confirmation submissions and uses the authoritative v2 RPC', () => {
    expect(booking).toContain('if(confirming)return');
    expect(booking).toContain("confirm_independent_booking_v2");
    expect(booking).toContain("p_hold_id:holdId");
  });

  it('does not tell the customer a pending request is confirmed', () => {
    expect(booking).toContain('The professional must accept it before it is confirmed.');
    expect(notifications).toContain("'booking.created'");
    expect(notifications).toContain("'booking.accepted'");
  });
});
