import { describe, expect, it } from 'vitest';
import { mapWorkforceScheduleRpcError } from '@/lib/workforce-schedule-errors';

describe('workforce schedule RPC HTTP error mapping', () => {
  it.each([
    [{ code: '23P01', message: 'exclusion_violation' }, 409, 'schedule_overlap'],
    [{ code: '23505', message: 'unique_violation' }, 409, 'schedule_exists'],
    [{ message: 'schedule_idempotency_conflict' }, 409, 'idempotency_conflict'],
    [{ message: 'branch_not_found' }, 403, 'invalid_assignment'],
    [{ message: 'invalid_assignment' }, 403, 'invalid_assignment'],
    [{ message: 'salon_not_found' }, 404, 'salon_not_found'],
    [{ message: 'schedule_not_found' }, 404, 'schedule_not_found'],
    [{ message: 'forbidden' }, 403, 'forbidden'],
    [{ message: 'invalid_schedule_details' }, 400, 'invalid_schedule']
  ] as const)('maps %o to %i %s', (error, status, code) => {
    expect(mapWorkforceScheduleRpcError(error)).toMatchObject({ status, code });
  });

  it('leaves unknown database errors to the shared database error handler', () => {
    expect(mapWorkforceScheduleRpcError({ code: 'XX000', message: 'unexpected' })).toBeNull();
    expect(mapWorkforceScheduleRpcError(null)).toBeNull();
  });
});
