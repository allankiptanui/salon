import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');
const schemas = read('lib/salon-schemas.ts');
const services = read('app/api/v1/salon/services/route.ts');
const slots = read('app/api/v1/salon/slots/route.ts');
const booking = read('app/api/v1/salon/appointments/route.ts');
const wizard = read('components/booking-wizard.tsx');

describe('authenticated salon booking tenant and branch contract', () => {
  it('requires branch and recipient data in the request schemas', () => {
    expect(schemas).toContain('branch: z.string().uuid()');
    expect(schemas).toContain('branchId: z.string().uuid()');
    expect(schemas).toContain('recipientAge: z.number().int().min(0).max(120)');
    expect(schemas).toContain('recipientName: z.string().trim().min(2).max(80)');
  });

  it('scopes the service catalogue to the active salon and selected branch', () => {
    expect(services).toContain(".eq('salon_id', session.salonId)");
    expect(services).toContain(".eq('id', branchId).eq('salon_id', session.salonId).eq('active', true)");
    expect(services).toContain(".eq('branch_id', branchId).eq('active', true)");
    expect(services).toContain(".eq('salon_id', session.salonId).eq('role', 'staff').eq('active', true)");
    expect(services).toContain(".eq('salon_id', session.salonId).in('staff_id', activeStaffIds)");
  });

  it('validates branch, service, stylist and service assignment before availability lookup', () => {
    expect(slots).toContain(".eq('id', q.data.branch).eq('salon_id', g.s.salonId).eq('active', true)");
    expect(slots).toContain(".eq('salon_id', g.s.salonId).eq('branch_id', q.data.branch)");
    expect(slots).toContain(".eq('salon_id', g.s.salonId).eq('user_id', q.data.staff)");
    expect(slots).toContain(".eq('salon_id', g.s.salonId).eq('staff_id', q.data.staff)");
    expect(slots).toContain("rpc('get_slots_for_salon'");
    expect(slots).toContain('p_salon: g.s.salonId');
    expect(slots).toContain('p_branch: q.data.branch');
  });

  it('persists branch and recipient details through the atomic age-aware booking function', () => {
    expect(booking).toContain("rpc('book_appointment_for_salon_with_age'");
    expect(booking).toContain('p_salon: g.s.salonId');
    expect(booking).toContain('p_branch: body.data.branchId');
    expect(booking).toContain('p_recipient_age: body.data.recipientAge');
    expect(booking).toContain('p_recipient_name: body.data.recipientName');
    expect(booking).toContain("req.headers.get('idempotency-key')");
    expect(wizard).toContain('branchId, serviceId: service.id');
    expect(wizard).toContain('recipientAge: Number(recipientAge)');
    expect(wizard).toContain('recipientName: recipientName.trim()');
    expect(wizard).not.toContain('familyMemberId: familyMemberId');
  });
});
