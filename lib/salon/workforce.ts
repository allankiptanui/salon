export type RecordedBreak = { started_at: string; ended_at: string | null };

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

  let breakMilliseconds = 0;
  if (intervals.length) {
    let currentStart = intervals[0].start;
    let currentEnd = intervals[0].end;
    for (const interval of intervals.slice(1)) {
      if (interval.start <= currentEnd) {
        currentEnd = Math.max(currentEnd, interval.end);
      } else {
        breakMilliseconds += currentEnd - currentStart;
        currentStart = interval.start;
        currentEnd = interval.end;
      }
    }
    breakMilliseconds += currentEnd - currentStart;
  } else {
    breakMilliseconds = Math.max(0, legacyBreakMinutes) * 60_000;
  }

  const shiftMilliseconds = shiftEnd - shiftStart;
  return Math.max(0, Math.floor((shiftMilliseconds - Math.min(shiftMilliseconds, breakMilliseconds)) / 60_000));
}
