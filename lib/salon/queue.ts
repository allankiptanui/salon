export type QueuePositionEntry = {
  branch_id: string;
  queue_date: string;
  queue_number: number;
  status: string;
};

/**
 * Queue positions count only customers still waiting. Called and offered
 * customers are handled separately and must not inflate later positions.
 * Input order must be queue-number ascending within each branch/day.
 */
export function queuePositions(entries: QueuePositionEntry[]): (number | null)[] {
  const counts = new Map<string, number>();
  return entries.map((entry) => {
    if (entry.status !== 'waiting') return null;
    const key = `${entry.branch_id}:${entry.queue_date}`;
    const position = (counts.get(key) ?? 0) + 1;
    counts.set(key, position);
    return position;
  });
}
