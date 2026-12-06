export function normalizeKenyanPhone(value: string): string {
  const digits = value.replace(/[\s()+-]/g, '');
  if (/^254[17]\d{8}$/.test(digits)) return digits;
  if (/^0[17]\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^[17]\d{8}$/.test(digits)) return `254${digits}`;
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


export type ParsedMpesaStkCallback = {
  checkoutRequestId: string;
  merchantRequestId: string;
  resultCode: number;
  resultDescription: string | null;
  amount: number | null;
  receiptNumber: string | null;
  phone: string | null;
};

export function parseMpesaStkCallback(payload: unknown): ParsedMpesaStkCallback | null {
  if (!payload || typeof payload !== 'object') return null;
  const body = (payload as { Body?: { stkCallback?: Record<string, unknown> } }).Body;
  const callback = body?.stkCallback;
  if (!callback || typeof callback !== 'object') return null;

  const checkoutRequestId = callback.CheckoutRequestID;
  const merchantRequestId = callback.MerchantRequestID;
  const resultCode = callback.ResultCode;
  if (typeof checkoutRequestId !== 'string' || !checkoutRequestId.trim() || checkoutRequestId.length > 128 ||
      typeof merchantRequestId !== 'string' || !merchantRequestId.trim() || merchantRequestId.length > 128 ||
      typeof resultCode !== 'number' || !Number.isInteger(resultCode)) return null;

  const rawItems = (callback.CallbackMetadata as { Item?: unknown } | undefined)?.Item;
  const items = Array.isArray(rawItems) ? rawItems as { Name?: unknown; Value?: unknown }[] : [];
  const value = (name: string): unknown => items.find((item) => item?.Name === name)?.Value;
  const rawAmount = value('Amount');
  const numericAmount = rawAmount === null || rawAmount === undefined || rawAmount === ''
    ? null
    : Number(rawAmount);
  const rawPhone = value('PhoneNumber');
  const rawReceipt = value('MpesaReceiptNumber');
  const rawDescription = callback.ResultDesc;

  return {
    checkoutRequestId: checkoutRequestId.trim(),
    merchantRequestId: merchantRequestId.trim(),
    resultCode,
    resultDescription: typeof rawDescription === 'string' ? rawDescription.slice(0, 250) : null,
    amount: numericAmount !== null && Number.isFinite(numericAmount) ? numericAmount : null,
    receiptNumber: rawReceipt === null || rawReceipt === undefined ? null : String(rawReceipt),
    phone: rawPhone === null || rawPhone === undefined ? null : String(rawPhone)
  };
}
