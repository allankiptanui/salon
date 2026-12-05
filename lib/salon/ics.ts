// "Add to calendar" file (RFC 5545). Pure so it can be tested; the browser downloads the result.
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function makeIcs(e: { uid: string; title: string; startIso: string; durationMin: number; location?: string; description?: string }, now = new Date()): string {
  const start = new Date(e.startIso);
  const end = new Date(start.getTime() + e.durationMin * 60_000);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lilland Salon//Booking//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${esc(e.uid)}@lilland-salon`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(e.title)}`, ...(e.location ? [`LOCATION:${esc(e.location)}`] : []), ...(e.description ? [`DESCRIPTION:${esc(e.description)}`] : []),
    'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n') + '\r\n';
}
