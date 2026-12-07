import { describe, expect, it } from 'vitest';
import { appointmentSearchFilter, normalizeBookingSearch, profileSearchFilter } from '@/lib/salon/booking-search';

describe('booking search', () => {
  it('normalizes user-entered filter syntax', () => {
    expect(normalizeBookingSearch('  Allan,(Meli)%  ')).toBe('Allan  Meli');
  });

  it('searches customer name and Kenyan phone formats', () => {
    const filter = profileSearchFilter('0712 345 678');
    expect(filter).toContain('full_name.ilike.%0712 345 678%');
    expect(filter).toContain('phone.ilike.%0712345678%');
    expect(filter).toContain('phone.ilike.%254712345678%');
  });

  it('combines notes and valid customer IDs without accepting arbitrary IDs', () => {
    const id = '3f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f60';
    expect(appointmentSearchFilter('haircut', [id, 'not-a-uuid']))
      .toBe('notes.ilike.%haircut%,customer_id.in.(' + id + ')');
    expect(appointmentSearchFilter('haircut', ['not-a-uuid'])).toBe('notes.ilike.%haircut%');
  });
});
