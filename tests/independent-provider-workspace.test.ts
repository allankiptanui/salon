import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const page = readFileSync('app/provider/bookings/page.tsx', 'utf8');
const layout = readFileSync('app/provider/layout.tsx', 'utf8');
const component = readFileSync('components/independent-provider-bookings.tsx', 'utf8');
const bookingRead = readFileSync('supabase/migrations/20261217123449_independent_provider_booking_operations_read_v1.sql', 'utf8');
const bookingDetailGuard = readFileSync('supabase/migrations/20261217123657_independent_provider_booking_detail_account_scope_guard_v1.sql', 'utf8');
const actionGuard = readFileSync('supabase/migrations/20261217123942_independent_booking_action_security_idempotency_destination_guard_v1.sql', 'utf8');
const disclosureGate = readFileSync('supabase/migrations/20261219062917_independent_provider_booking_disclosure_gate_v1.sql', 'utf8');

describe('independent provider workspace and booking inbox', () => {
  it('requires an authenticated user and resolves only active independent memberships', () => {
    expect(page).toContain("if (!user) redirect('/login?next=/provider/bookings')");
    expect(page).toContain(".eq('user_id', user.id).eq('active', true)");
    expect(page).toContain("account.provider_type !== 'independent' || account.status !== 'active'");
    expect(page).toContain("!accounts.some(account => account.id === params.account)");
  });

  it('requires explicit account selection when the user has multiple independent accounts', () => {
    expect(page).toContain("!params.account && accounts.length > 1");
    expect(page).toContain('Choose a provider account');
    expect(page).toContain('href={pageHref(account.id');
  });

  it('passes the server-validated account to the existing bounded booking RPC', () => {
    expect(page).toContain("db.rpc('get_independent_provider_bookings'");
    expect(page).toContain('p_provider_account_id: account.id');
    expect(page).toContain('p_limit: PAGE_SIZE');
    expect(page).toContain('p_offset: (page - 1) * PAGE_SIZE');
    expect(bookingRead).toContain('public.provider_account_has_access(p_provider_account_id)');
    expect(bookingRead).toContain("pa.provider_type='independent' and pa.status='active'");
  });

  it('keeps booking details and mutations protected by database account authorization', () => {
    expect(component).toContain("db.rpc('get_independent_provider_booking_detail'");
    expect(component).toContain("db.rpc('respond_independent_booking'");
    expect(component).toContain("db.rpc('advance_independent_booking'");
    expect(bookingDetailGuard).toContain('a.provider_account_id=p_provider_account_id');
    expect(actionGuard).toContain('private.provider_account_can_manage_professionals(v_appointment.provider_account_id)');
    expect(disclosureGate).toContain("v_contact_visible := v_appointment.status in ('confirmed','in_service')");
    expect(disclosureGate).toContain("if v_appointment.status not in ('confirmed','in_service') then");
  });

  it('captures reasons for provider decline, cancellation and no-show actions', () => {
    expect(component).toContain("action:'decline'|'cancel'|'no_show'");
    expect(component).toContain("setReasonTarget({booking:row,action:'cancel'})");
    expect(component).toContain("setReasonTarget({booking:row,action:'no_show'})");
    expect(component).toContain('reasonDraft.trim().length<5');
    expect(component).toContain('maxLength={500}');
    expect(component).toContain("p_next_status:action,p_reason:reason??null");
    expect(component).toContain("reasonTarget.action==='no_show'");
    expect(component).toContain('A no-show can only be recorded after the scheduled appointment end time.');
    expect(component).toContain('The appointment must have passed its scheduled end time.');
    expect(actionGuard).toContain("length(btrim(coalesce(p_reason,'')))<5");
    expect(actionGuard).toContain("p_next_status='no_show'");
    expect(actionGuard).toContain("now()<v_appointment.ends_at");
  });

  it('does not show mutation controls to read-only provider members', () => {
    expect(page).toContain("['owner', 'admin', 'manager'].includes(account.role)");
    expect(component).toContain('canManage&&row.status');
  });

  it('hides customer contact details until a booking is accepted', () => {
    expect(component).toContain("['confirmed','in_service'].includes(row.status)?");
    expect(component).toContain('Customer contact details and private mobile destination are shared after you accept this booking.');
  });

  it('provides workspace navigation and uses the professional timezone for booking times', () => {
    expect(layout).toContain('Independent provider navigation');
    expect(layout).toContain("href: '/provider/bookings'");
    expect(layout).toContain("href: '/provider/settings'");
    expect(component).toContain('when(row.starts_at,timezone)');
    expect(page).toContain("profile?.timezone || 'Africa/Nairobi'");
  });
});
