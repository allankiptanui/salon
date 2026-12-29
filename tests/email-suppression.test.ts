import { describe, expect, it, vi } from 'vitest';
import { checkEmailSuppression } from '@/lib/notifications/email-suppression';

function createDb(result: { data: unknown; error: unknown }) {
  const maybeSingle = vi.fn().mockResolvedValue(result);
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { db: { from }, from, select, eq, maybeSingle };
}

describe('checkEmailSuppression', () => {
  it('normalizes the address and returns suppressed when it is on the global list', async () => {
    const mock = createDb({ data: { email: 'blocked@example.com' }, error: null });
    await expect(checkEmailSuppression(mock.db, '  BLOCKED@Example.com ')).resolves.toBe('suppressed');
    expect(mock.from).toHaveBeenCalledWith('email_suppressions');
    expect(mock.select).toHaveBeenCalledWith('email');
    expect(mock.eq).toHaveBeenCalledWith('email', 'blocked@example.com');
  });

  it('returns clear only after a successful lookup with no matching row', async () => {
    const mock = createDb({ data: null, error: null });
    await expect(checkEmailSuppression(mock.db, 'allowed@example.com')).resolves.toBe('clear');
  });

  it('fails closed when the suppression lookup returns a database error', async () => {
    const mock = createDb({ data: null, error: new Error('database unavailable') });
    await expect(checkEmailSuppression(mock.db, 'allowed@example.com')).resolves.toBe('unavailable');
  });

  it('fails closed when the lookup throws', async () => {
    const db = { from: vi.fn(() => { throw new Error('connection unavailable'); }) };
    await expect(checkEmailSuppression(db, 'allowed@example.com')).resolves.toBe('unavailable');
  });

  it('does not treat an empty address as clear', async () => {
    const mock = createDb({ data: null, error: null });
    await expect(checkEmailSuppression(mock.db, '   ')).resolves.toBe('unavailable');
    expect(mock.from).not.toHaveBeenCalled();
  });
});
