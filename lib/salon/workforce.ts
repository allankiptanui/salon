export type RecordedBreak = { started_at: string; ended_at: string | null };

/**
 * Calculates payable shift minutes.
 *
 * The first 40 minutes of recorded breaks in a shift are paid and therefore
 * remain part of working time. Only the portion of actual break time above
 * that allowance is deducted. Overlapping intervals are merged so the same
 * minute can never be deducted twice.
 */
export function calculateNetShiftMinutes(
  clockInAt: string,
  clockOutAt: string,
  breaks: RecordedBreak[],
  legacyBreakMinutes = 0
): number {
  const shiftStart = new Date(clockInAt).getTime();
  const shiftEnd = new Date(clockOutAt).getTime();
  if (!Number.isFinite(shiftStart) || !Number.isFinite(shiftEnd) || shiftEnd <= shiftStart) return 0;

  const intervals = breaks
    .filter((item) => item.ended_at)
    .map((item) => ({
      start: Math.max(shiftStart, new Date(item.started_at).getTime()),
      end: Math.min(shiftEnd, new Date(item.ended_at as string).getTime())
    }))
    .filter((item) => Number.isFinite(item.start) && Number.isFinite(item.end) && item.end > item.start)
    .sort((a, b) => a.start - b.start);

  let actualBreakMilliseconds = 0;
  if (intervals.length) {
    let currentStart = intervals[0].start;
    let currentEnd = intervals[0].end;
    for (const interval of intervals.slice(1)) {
      if (interval.start <= currentEnd) {
        currentEnd = Math.max(currentEnd, interval.end);
      } else {
        actualBreakMilliseconds += currentEnd - currentStart;
        currentStart = interval.start;
        currentEnd = interval.end;
      }
    }
    actualBreakMilliseconds += currentEnd - currentStart;
  } else {
    actualBreakMilliseconds = Math.max(0, legacyBreakMinutes) * 60_000;
  }

  const shiftMilliseconds = shiftEnd - shiftStart;
  const unpaidBreakMilliseconds = Math.max(0, actualBreakMilliseconds - 40 * 60_000);
  return Math.max(0, Math.floor((shiftMilliseconds - Math.min(shiftMilliseconds, unpaidBreakMilliseconds)) / 60_000));
}
