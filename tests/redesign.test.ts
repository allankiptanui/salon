import { describe, it, expect } from 'vitest';
import { monthGrid, weekStart, weekDays, shiftMonth, groupSlots, nairobiHour, viewRange, stepDate, viewTitle, groupByDay, isView } from '@/lib/salon/calendar';
import { makeIcs } from '@/lib/salon/ics';
import { safeNext, validateAuth, passwordStrength } from '@/lib/salon/auth';
import { customerStats } from '@/lib/salon/crm';

describe('calendar maths', () => {
  it('weeks start on Monday', () => {
    expect(weekStart('2026-12-05')).toBe('2026-11-30');   // Saturday -> Monday
    expect(weekStart('2026-11-30')).toBe('2026-11-30');   // Monday stays
    expect(weekStart('2026-12-06')).toBe('2026-11-30');   // Sunday belongs to the week before
    expect(weekDays('2026-12-05').length).toBe(7);
  });
  it('month grids are whole weeks and cover the month', () => {
    for (const ym of ['2026-02', '2026-03', '2026-12', '2027-01', '2028-02']) {
      const g = monthGrid(ym);
      expect(g.length % 7).toBe(0);
      expect(g.length >= 28 && g.length <= 42).toBe(true);
      expect(g.filter((c) => c.inMonth).length).toBe(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate());
      expect(new Date(`${g[0].date}T12:00:00Z`).getUTCDay()).toBe(1);
    }
  });
  it('shifts months across year ends', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01'); expect(shiftMonth('2026-01', -1)).toBe('2025-12'); expect(shiftMonth('2026-05', 0)).toBe('2026-05');
  });
  it('views: ranges, stepping, titles', () => {
    expect(viewRange('day', '2026-12-05')).toEqual(['2026-12-05', '2026-12-05']);
    expect(viewRange('week', '2026-12-05')).toEqual(['2026-11-30', '2026-12-06']);
    const [a, b] = viewRange('month', '2026-12-15'); expect(a <= '2026-12-01' && b >= '2026-12-31').toBe(true);
    expect(stepDate('day', '2026-12-31', 1)).toBe('2027-01-01'); expect(stepDate('week', '2026-12-05', -1)).toBe('2026-11-28');
    expect(stepDate('month', '2026-12-15', 1)).toBe('2027-01-01');
    expect(viewTitle('month', '2026-12-05')).toBe('December 2026');
    expect(isView('week') && !isView('year')).toBe(true);
  });
  it('groups slots into morning, afternoon, evening in Nairobi time', () => {
    const s = ['2026-12-07T05:00:00Z', '2026-12-07T08:30:00Z', '2026-12-07T09:00:00Z', '2026-12-07T14:30:00Z', '2026-12-07T15:00:00Z'];   // 08:00 11:30 12:00 17:30 18:00
    expect(nairobiHour(s[0])).toBe(8);
    const g = groupSlots(s);
    expect(g.map((x) => `${x.label}:${x.slots.length}`).join(',')).toBe('Morning:2,Afternoon:1,Evening:2');
    expect(groupSlots([]).length).toBe(0);
  });
  it('groups appointments by Nairobi day (a 22:30 UTC booking is already tomorrow in Nairobi)', () => {
    const m = groupByDay([{ starts_at: '2026-12-05T22:30:00Z' }, { starts_at: '2026-12-06T06:00:00Z' }, { starts_at: '2026-12-05T10:00:00Z' }]);
    expect([...m.keys()].join(',')).toBe('2026-12-05,2026-12-06');
    expect(m.get('2026-12-06')!.length).toBe(2);
    expect(m.get('2026-12-06')![0].starts_at).toBe('2026-12-05T22:30:00Z');
  });
});

describe('calendar file', () => {
  it('builds a valid .ics with escaped text and the right end time', () => {
    const ics = makeIcs({ uid: 'abc', title: 'Cut, colour; style', startIso: '2026-12-07T07:00:00Z', durationMin: 90, location: 'Moi Ave, Nairobi' }, new Date('2026-12-01T00:00:00Z'));
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.includes('DTSTART:20261207T070000Z')).toBe(true);
    expect(ics.includes('DTEND:20261207T083000Z')).toBe(true);
    expect(ics.includes('SUMMARY:Cut\\, colour\; style')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
});

describe('auth helpers', () => {
  it('only follows safe redirects', () => {
    expect(safeNext('/app/customer/book')).toBe('/app/customer/book');
    for (const bad of ['//evil.com', 'https://evil.com', 'javascript:alert(1)', '/\\evil.com', '/ok\r\nSet-Cookie: x=1', '', null, undefined]) expect(safeNext(bad as any)).toBe('/app');
  });
  it('validates sign-in and sign-up fields', () => {
    expect(Object.keys(validateAuth('login', { email: 'a@b.co', password: 'x' })).length).toBe(0);
    expect(validateAuth('login', { email: 'nope', password: '' }).email !== undefined).toBe(true);
    const e = validateAuth('signup', { full_name: 'A', phone: '12ab', email: 'a@b', password: 'short' });
    expect(Object.keys(e).sort().join(',')).toBe('confirm_password,email,full_name,password,phone');
    expect(Object.keys(validateAuth('signup', { full_name: 'Faith W', phone: '0712 345 678', email: 'f@x.co', password: 'longenough1', confirm_password: 'longenough1' })).length).toBe(0);
    expect(Object.keys(validateAuth('signup', { full_name: 'Faith W', phone: '', email: 'f@x.co', password: 'longenough1', confirm_password: 'longenough1' })).length).toBe(0);
  });
  it('scores passwords from 0 to 4', () => {
    expect(passwordStrength('').score).toBe(0); expect(passwordStrength('abc').score).toBe(1);
    expect(passwordStrength('Abcdefgh1!xyz').score).toBe(4);
  });
});

describe('customer stats', () => {
  it('counts visits, spend, cancellations and no-shows', () => {
    const s = customerStats([
      { status: 'completed', price: 2000, starts_at: '2026-01-01T07:00:00Z' }, { status: 'completed', price: 1000, starts_at: '2026-03-01T07:00:00Z' },
      { status: 'cancelled', price: 500, starts_at: '2026-02-01T07:00:00Z' }, { status: 'no_show', price: 500, starts_at: '2026-02-02T07:00:00Z' }, { status: 'pending', price: 900, starts_at: '2027-01-01T07:00:00Z' }
    ]);
    expect(s.visits).toBe(2); expect(s.spend).toBe(3000); expect(s.avg).toBe(1500); expect(s.cancelled).toBe(1); expect(s.noShows).toBe(1);
    expect(s.first).toBe('2026-01-01T07:00:00Z'); expect(s.last).toBe('2026-03-01T07:00:00Z');
    expect(customerStats([]).avg).toBe(0);
  });
});
