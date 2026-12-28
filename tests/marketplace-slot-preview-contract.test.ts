import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const marketplace = readFileSync('components/independent-marketplace.tsx', 'utf8');
const booking = readFileSync('components/independent-booking.tsx', 'utf8');
const profile = readFileSync('app/marketplace/professionals/[id]/page.tsx', 'utf8');
const migration = readFileSync('supabase/migrations/20261219192311_marketplace_public_slot_preview_v1.sql', 'utf8');
const optimization = readFileSync('supabase/migrations/20261219192356_marketplace_slot_preview_query_efficiency_v1.sql', 'utf8');

describe('marketplace public slot previews', () => {
  it('shows up to three actual slot starts on date-filtered service cards', () => {
    expect(marketplace).toContain('/api/marketplace/public/availability');
    expect(marketplace).toContain('availability_slots?: string[]');
    expect(marketplace).toContain('Next available on');
    expect(marketplace).toContain('Up to three preview times');
  });

  it('carries the chosen service and date into the booking profile', () => {
    expect(marketplace).toContain('&date=${availabilityDate}');
    expect(profile).toContain('searchParams?:Promise<{service?:string;date?:string;slot?:string}>');
    expect(profile).toContain('initialServiceId={query.service} initialDate={query.date}');
  });

  it('allows public availability preview without weakening the hold flow', () => {
    expect(booking).toContain("fetch('/api/marketplace/public/availability'");
    expect(booking).not.toContain('preview_independent_marketplace_service_slots');
    expect(booking).toContain("db.rpc('hold_independent_booking_slot'");
    expect(booking).toContain("db.rpc('confirm_independent_booking_v2'");
    expect(booking).toContain('if(authError||!user)');
    expect(booking).toContain("window.location.assign('/login?next='+encodeURIComponent(nextUrl.pathname+nextUrl.search+'#book'))");
  });

  it('returns only bounded service slot previews to anon and authenticated callers', () => {
    expect(migration).toContain('returns table(service_id uuid, slots timestamptz[])');
    expect(migration).toContain('limit 3');
    expect(migration).toContain('cardinality(p_service_ids)>30');
    expect(migration).toContain('grant execute on function public.preview_independent_marketplace_service_slots(date,uuid[]) to anon, authenticated');
    expect(migration).toContain('revoke all on function public.preview_independent_marketplace_service_slots(date,uuid[]) from public');
  });

  it('optimizes previews to compute each requested service slot set once', () => {
    expect(optimization).toContain('cross join lateral');
    expect(optimization).toContain('cardinality(preview.slots)>0');
    expect(optimization).toContain('limit 3');
  });
});
