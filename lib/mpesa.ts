import 'server-only';

const darajaBaseUrl = () =>
  process.env.MPESA_ENVIRONMENT === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}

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

async function getAccessToken(): Promise<string> {
  const credentials = Buffer.from(
    `${required('MPESA_CONSUMER_KEY')}:${required('MPESA_CONSUMER_SECRET')}`
  ).toString('base64');
  const response = await fetch(
    `${darajaBaseUrl()}/oauth/v1/generate?grant_type=client_credentials`,
    { headers: { Authorization: `Basic ${credentials}` }, cache: 'no-store' }
  );
  const body = await response.json().catch(() => ({})) as { access_token?: string };
  if (!response.ok || !body.access_token) {
    throw new Error('mpesa_authentication_failed');
  }
  return body.access_token;
}

export type StkPushResult = {
  merchantRequestId: string;
  checkoutRequestId: string;
  customerMessage?: string;
};

export async function initiateMpesaStkPush(input: {
  phone: string;
  amount: number;
  accountReference: string;
  transactionDescription: string;
}): Promise<StkPushResult> {
  if (!Number.isInteger(input.amount) || input.amount < 1) {
    throw new Error('invalid_payment_amount');
  }

  const shortcode = required('MPESA_SHORTCODE');
  const timestamp = mpesaTimestamp();
  const password = Buffer.from(
    `${shortcode}${required('MPESA_PASSKEY')}${timestamp}`
  ).toString('base64');
  const accessToken = await getAccessToken();

  const response = await fetch(`${darajaBaseUrl()}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    cache: 'no-store',
    body: JSON.stringify({
      BusinessShortCode: shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: process.env.MPESA_TRANSACTION_TYPE || 'CustomerPayBillOnline',
      Amount: input.amount,
      PartyA: input.phone,
      PartyB: shortcode,
      PhoneNumber: input.phone,
      CallBackURL: `${required('NEXT_PUBLIC_SITE_URL').replace(/\/$/, '')}/api/v1/payments/mpesa/callback?token=${encodeURIComponent(required('MPESA_CALLBACK_TOKEN'))}`,
      AccountReference: input.accountReference.slice(0, 12),
      TransactionDesc: input.transactionDescription.slice(0, 13)
    })
  });

  const body = await response.json().catch(() => ({})) as {
    ResponseCode?: string;
    errorCode?: string;
    errorMessage?: string;
    MerchantRequestID?: string;
    CheckoutRequestID?: string;
    CustomerMessage?: string;
  };

  if (!response.ok || body.ResponseCode !== '0' ||
      !body.MerchantRequestID || !body.CheckoutRequestID) {
    // Do not log or return provider payloads; they can contain sensitive metadata.
    throw new Error('mpesa_stk_request_failed');
  }

  return {
    merchantRequestId: body.MerchantRequestID,
    checkoutRequestId: body.CheckoutRequestID,
    customerMessage: body.CustomerMessage
  };
}
