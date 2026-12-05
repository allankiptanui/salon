import { describe, it, expect } from 'vitest';
import { csvCell, toCsv } from '../lib/salon/csv';
import { change, derive, pct, type Metrics } from '../lib/salon/metrics';
import { rangeQuery, serviceBody, staffBody } from '../lib/salon-schemas';

describe('csv', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('x\ny')).toBe('"x\ny"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(1200)).toBe('1200');
  });
  it('neutralises spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("http://evil")')).toBe(`"'=HYPERLINK(""http://evil"")"`);
    expect(csvCell('+254712345678')).toBe("'+254712345678");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('-5')).toBe("'-5");
  });
  it('builds rows with CRLF', () => {
    expect(toCsv(['a', 'b'], [[1, 'x,y']])).toBe('a,b\r\n1,"x,y"\r\n');
  });
});

describe('metrics helpers', () => {
  it('pct and change', () => {
    expect(pct(1, 3)).toBe(33); expect(pct(5, 0)).toBe(0);
    expect(change(150, 100)).toEqual({ text: '+50%', up: true });
    expect(change(50, 100)).toEqual({ text: '-50%', up: false });
    expect(change(0, 0)).toEqual({ text: 'no change', up: null });
    expect(change(10, 0)).toEqual({ text: 'new', up: true });
  });
  it('derives rates from the database numbers', () => {
    const m = { month: { completed: 3, revenue: 3000, no_shows: 1, bookings: 5, cancelled: 1 }, customers: { repeat: 1, with_completed: 2 } } as unknown as Metrics;
    expect(derive(m)).toEqual({ noShowRate: 25, retention: 50, avgTicket: 1000 });
  });
});

describe('manager request validation', () => {
  it('service rules', () => {
    expect(serviceBody.safeParse({ name: 'Cut', durationMin: 45, price: 800 }).success).toBe(true);
    expect(serviceBody.safeParse({ name: 'Cut', durationMin: 40, price: 800 }).success).toBe(false);
    expect(serviceBody.safeParse({ name: '', durationMin: 30, price: 800 }).success).toBe(false);
    expect(serviceBody.safeParse({ name: 'Cut', durationMin: 30, price: -1 }).success).toBe(false);
  });
  it('staff hours rules', () => {
    const id = '3f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f60';
    const ok = { active: true, serviceIds: [id], hours: [{ weekday: 1, start: '09:00', end: '17:00' }] };
    expect(staffBody.safeParse(ok).success).toBe(true);
    expect(staffBody.safeParse({ ...ok, hours: [{ weekday: 1, start: '17:00', end: '09:00' }] }).success).toBe(false);
    expect(staffBody.safeParse({ ...ok, hours: [{ weekday: 1, start: '09:00', end: '10:00' }, { weekday: 1, start: '11:00', end: '12:00' }] }).success).toBe(false);
    expect(staffBody.safeParse({ ...ok, hours: [{ weekday: 8, start: '09:00', end: '10:00' }] }).success).toBe(false);
    expect(staffBody.safeParse({ ...ok, hours: [{ weekday: 1, start: '9:00', end: '10:00' }] }).success).toBe(false);
  });
  it('report range', () => {
    expect(rangeQuery.safeParse({ from: '2026-12-01', to: '2026-12-31' }).success).toBe(true);
    expect(rangeQuery.safeParse({ from: '2026-12-31', to: '2026-12-01' }).success).toBe(false);
    expect(rangeQuery.safeParse({ from: '2025-01-01', to: '2026-12-31' }).success).toBe(false);
  });
});
