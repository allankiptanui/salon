// 0712345678 | +254712345678 | 254712345678 | 0712 345 678 -> 254712345678 ; invalid -> null
export function normalizeKePhone(input: string): string | null {
  const m = input.replace(/[\s\-()]/g, '').match(/^(?:\+?254|0)?([17]\d{8})$/);
  return m ? `254${m[1]}` : null;
}
