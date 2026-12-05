export function normalizeKenyanPhone(value: string): string {
  const digits = value.replace(/[\\s()+-]/g, '');
  if (/^254[17]\\d{8}$/.test(digits)) return digits;
  if (/^0[17]\\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^[17]\\d{8}$/.test(digits)) return `254${digits}`;
  throw new Error('invalid_phone');
}

export function mpesaTimestamp(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}${get('month')}${get('day')}${get('hour')}${get('minute')}${get('second')}`;
}
