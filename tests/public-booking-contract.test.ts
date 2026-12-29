import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const tenant = readFileSync('lib/salon/public-booking.ts', 'utf8');
const identity = readFileSync('lib/request-identity.ts', 'utf8');
const catalog = readFileSync('app/api/v1/public/booking/catalog/route.ts', 'utf8');
const policies = readFileSync('app/api/v1/public/booking/policies/route.ts', 'utf8');
const quote = readFileSync('app/api/v1/public/booking/quote/route.ts', 'utf8');
const slots = readFileSync('app/api/v1/public/booking/slots/route.ts', 'utf8');
const booking = readFileSync('app/api/v1/public/booking/route.ts', 'utf8');
const wizard = readFileSync('components/guest-booking-wizard.tsx', 'utf8');
const page = readFileSync('app/(site)/book/page.tsx', 'utf8');

describe('public Salon booking tenant and abuse boundary', () => {
  it('resolves an explicit active salon slug and fails closed for ambiguous unqualified tenancy', () => {
    expect(tenant).toContain("eq('slug', salonSlug).eq('active', true).maybeSingle()");
    expect(tenant).toContain(".select('id').eq('active', true).limit(2)");
    expect(tenant).toContain('data.length !== 1');
    expect(tenant).not.toContain("'lilland-salon'");
    expect(page).toContain('isPublicSalonSlug(salonSlug)');
  });

  it('requires a valid ingress identity and rate-limits every public read endpoint', () => {
    expect(identity).toContain('isIP(address)');
    for (const source of [catalog, policies, quote, slots]) {
      expect(source).toContain('trustedClientIp(req.headers)');
      expect(source).toContain('request_identity_unavailable');
      expect(source).toContain('rateLimit(');
      expect(source).toContain('getPublicSalonId(');
    }
  });

  it('scopes catalog, price quote, and availability to the resolved salon', () => {
    expect(catalog).toContain(".eq('salon_id', salonId)");
    expect(quote).toContain(".eq('salon_id', salonId)");
    expect(quote).toContain("db.from('salons').select('currency').eq('id', salonId)");
    expect(slots).toContain(".eq('salon_id', salonId)");
    expect(slots).toContain(".eq('role', 'staff').eq('active', true)");
    expect(slots).toContain(".eq('service_id', service)");
    expect(slots).toContain("rpc('get_slots_for_salon'");
  });

  it('bounds guest booking requests and requires idempotency and current policy acceptance', () => {
    expect(booking).toContain('raw.length > 16_384');
    expect(booking).toContain("req.headers.get('idempotency-key')");
    expect(booking).toContain('acceptedPolicyVersionIds: z.array(z.string().uuid()).length(2)');
    expect(booking).toContain("rpc('book_guest_appointment_with_policy_consent_for_salon'");
    expect(booking).toContain("httpOnly: true");
    expect(booking).not.toContain('initiate_mpesa');
    expect(booking).not.toContain('daraja');
  });

  it('propagates the tenant slug from the public page through every booking step', () => {
    expect(wizard).toContain('salonSlug');
    expect(wizard).toContain("fetch('/api/v1/public/booking/catalog' + salonQuery");
    expect(wizard).toContain("salon: salonSlug");
    expect(wizard).toContain('...(salonSlug ? { salonSlug } : {})');
    expect(wizard).toContain("router.replace('/signup?guestBooking=1'");
  });
});
