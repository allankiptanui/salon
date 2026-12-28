import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const component = readFileSync('components/independent-marketplace.tsx', 'utf8');
const migration = readFileSync('supabase/migrations/20261219191900_marketplace_date_specific_availability_v1.sql', 'utf8');
const normalizedMigration = migration.replace(/\s+/g, ' ').toLowerCase();
const expectSql = (fragment: string) => {
  expect(normalizedMigration).toContain(fragment.replace(/\s+/g, ' ').toLowerCase());
};

describe('independent marketplace date availability', () => {
  it('offers a date filter and checks both initial and subsequent pages', () => {
    expect(component).toContain('const [availabilityDate, setAvailabilityDate] = useState');
    expect(component).toContain('type="date"');
    expect(component.match(/\/api\/marketplace\/public\/availability/g)).toHaveLength(2);
    expect(component).not.toContain('preview_independent_marketplace_service_slots');
    expect(component).toContain('p_date: availabilityDate');
  });

  it('filters results by service IDs returned from the availability RPC', () => {
    expect(component).toContain('p_service_ids: pageRows.map(row => row.service_id)');
    expect(component).toContain('.filter(row => previews.has(row.service_id))');
    expect(component).toContain('setHasMore(pageRows.length === 30)');
  });

  it('uses one private slot engine for authenticated booking and public discovery', () => {
    expectSql('private.compute_independent_booking_slots_core');
    expectSql('p_allow_public_discovery boolean');
    expectSql('private.compute_independent_booking_slots_core(\n    p_professional_profile_id,p_independent_service_id,p_date,false');
    expectSql('p.id,s.id,p_date,true');
  });

  it('checks all existing slot conflicts and service buffers', () => {
    for (const token of [
      'professional_availability_rules',
      'professional_availability_exceptions',
      'professional_time_off',
      'independent_appointments',
      'independent_appointment_slot_holds',
      'buffer_before_minutes',
      'buffer_after_minutes'
    ]) expectSql(token);
  });

  it('exposes only service IDs and caps public batch work', () => {
    expectSql('returns table(service_id uuid)');
    expectSql('cardinality(p_service_ids)>50');
    expectSql('p_date > current_date + 366');
    expectSql('grant execute on function public.filter_independent_marketplace_available_services(date,uuid[]) to anon, authenticated');
    expectSql('revoke all on function private.compute_independent_booking_slots_core(uuid,uuid,date,boolean) from public, anon, authenticated');
  });
});
