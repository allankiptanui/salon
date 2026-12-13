import { describe, expect, it } from 'vitest';
import { queuePositions } from '@/lib/salon/queue';

describe('queuePositions', () => {
  it('counts only waiting customers and leaves called/offered entries unnumbered', () => {
    expect(queuePositions([
      { branch_id: 'a', queue_date: '2026-12-07', queue_number: 1, status: 'waiting' },
      { branch_id: 'a', queue_date: '2026-12-07', queue_number: 2, status: 'called' },
      { branch_id: 'a', queue_date: '2026-12-07', queue_number: 3, status: 'offered' },
      { branch_id: 'a', queue_date: '2026-12-07', queue_number: 4, status: 'waiting' }
    ])).toEqual([1, null, null, 2]);
  });

  it('keeps branch and queue-day positions independent', () => {
    expect(queuePositions([
      { branch_id: 'a', queue_date: '2026-12-07', queue_number: 1, status: 'waiting' },
      { branch_id: 'b', queue_date: '2026-12-07', queue_number: 1, status: 'waiting' },
      { branch_id: 'a', queue_date: '2026-12-08', queue_number: 1, status: 'waiting' },
      { branch_id: 'a', queue_date: '2026-12-07', queue_number: 2, status: 'waiting' }
    ])).toEqual([1, 1, 1, 2]);
  });
});
