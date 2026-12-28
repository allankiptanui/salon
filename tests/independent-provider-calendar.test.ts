import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const page = readFileSync('app/provider/calendar/page.tsx', 'utf8');
const layout = readFileSync('app/provider/layout.tsx', 'utf8');

describe('independent provider calendar integration', () => {
  it('requires authentication and validates selected provider accounts against active memberships', () => {
    expect(page).toContain("if (!user) redirect('/login?next=/provider/calendar')");
    expect(page).toContain(".eq('user_id', user.id).eq('active', true)");
    expect(page).toContain("account.provider_type !== 'independent' || account.status !== 'active'");
    expect(page).toContain('!accounts.some(account => account.id === params.account)');
    expect(page).toContain("!params.account && accounts.length > 1");
  });

  it('uses the existing provider schedule summary and booking read RPCs', () => {
    expect(page).toContain("db.rpc('get_independent_provider_schedule_summary'");
    expect(page).toContain("db.rpc('get_independent_provider_bookings'");
    expect(page).toContain('p_from_date: weekStart');
    expect(page).toContain('p_to_date: weekEnd');
    expect(page).toContain('p_from: from');
    expect(page).toContain('p_to: to');
    expect(page).toContain('p_limit: 100');
  });

  it('calculates week boundaries in the professional timezone', () => {
    expect(page).toContain("profile?.timezone || 'Africa/Nairobi'");
    expect(page).toContain('localMidnightUtc(weekStart, timezone)');
    expect(page).toContain('localMidnightUtc(addDays(weekEnd, 1), timezone)');
    expect(page).toContain('localDate(booking.starts_at, timezone)');
  });

  it('shows existing weekly rules, date exceptions and approved or pending time off', () => {
    expect(page).toContain("db.from('professional_availability_rules')");
    expect(page).toContain("db.from('professional_availability_exceptions')");
    expect(page).toContain("db.from('professional_time_off')");
    expect(page).toContain("['pending', 'approved']");
    expect(page).toContain('Bookable hours');
    expect(page).toContain('Time off');
  });

  it('keeps the calendar read-only and links to existing availability settings', () => {
    expect(page).not.toContain('.insert(');
    expect(page).not.toContain('.update(');
    expect(page).not.toContain('.delete(');
    expect(page).toContain('href="/provider/settings">Manage availability');
    expect(page).toContain('href="/provider/bookings">Open booking inbox');
  });

  it('exposes the calendar through shared provider workspace navigation', () => {
    expect(layout).toContain("{ href: '/provider/calendar', label: 'Calendar' }");
  });
});
