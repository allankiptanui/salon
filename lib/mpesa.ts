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

export { normalizeKenyanPhone } from '@/lib/mpesa-utils';
import { mpesaTimestamp } from '@/lib/mpesa-utils';

let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 30_000) return cachedToken.value;
  const credentials = Buffer.from(
    `${required('MPESA_CONSUMER_KEY')}:${required('MPESA_CONSUMER_SECRET')}`
  ).toString('base64');
  const response = await fetch(
    `${darajaBaseUrl()}/oauth/v1/generate?grant_type=client_credentials`,
    { headers: { Authorization: `Basic ${credentials}` }, cache: 'no-store' }
  );
  const body = await response.json().catch(() => ({})) as { access_token?: string; expires_in?: string | number };
  if (!response.ok || !body.access_token) {
    throw new Error('mpesa_authentication_failed');
  }
  const lifetimeSeconds = Number(body.expires_in) || 3599;
  cachedToken = { value: body.access_token, expiresAt: Date.now() + Math.max(60, lifetimeSeconds - 30) * 1000 };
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


export type MpesaStkQueryResult = {
  responseCode: string;
  resultCode: string | null;
  resultDescription: string | null;
};

export async function queryMpesaStkStatus(checkoutRequestId: string): Promise<MpesaStkQueryResult> {
  if (!checkoutRequestId.trim() || checkoutRequestId.length > 128) {
    throw new Error('invalid_checkout_request_id');
  }
  const shortcode = required('MPESA_SHORTCODE');
  const timestamp = mpesaTimestamp();
  const password = Buffer.from(
    `${shortcode}${required('MPESA_PASSKEY')}${timestamp}`
  ).toString('base64');
  const accessToken = await getAccessToken();
  const response = await fetch(`${darajaBaseUrl()}/mpesa/stkpushquery/v1/query`, {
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
      CheckoutRequestID: checkoutRequestId
    })
  });
  const body = await response.json().catch(() => ({})) as {
    ResponseCode?: string;
    ResponseDescription?: string;
    ResultCode?: string | number;
    ResultDesc?: string;
  };
  if (!response.ok || String(body.ResponseCode) !== '0') {
    throw new Error('mpesa_stk_query_failed');
  }
  return {
    responseCode: String(body.ResponseCode),
    resultCode: body.ResultCode === undefined ? null : String(body.ResultCode),
    resultDescription: (body.ResultDesc ?? body.ResponseDescription ?? null)?.slice(0, 250) ?? null
  };
}
