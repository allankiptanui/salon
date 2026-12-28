import 'server-only';
import { MPESA_ENABLED } from '@/lib/salon/payment-availability';

const BASE_URL = process.env.MPESA_ENVIRONMENT === 'production'
  ? 'https://api.safaricom.co.ke'
  : 'https://sandbox.safaricom.co.ke';

function config() {
  if (!MPESA_ENABLED) throw new Error('mpesa_disabled');
  const consumerKey = process.env.MPESA_CONSUMER_KEY;
  const consumerSecret = process.env.MPESA_CONSUMER_SECRET;
  const shortcode = process.env.MPESA_SHORTCODE;
  const passkey = process.env.MPESA_PASSKEY;
  const callbackUrl = process.env.MPESA_CALLBACK_URL || (process.env.NEXT_PUBLIC_SITE_URL ? `${process.env.NEXT_PUBLIC_SITE_URL}/api/v1/payments/mpesa/callback` : '');
  const callbackToken = process.env.MPESA_CALLBACK_TOKEN;
  if (!consumerKey || !consumerSecret || !shortcode || !passkey || !callbackUrl || !callbackToken) {
    throw new Error('mpesa_not_configured');
  }
  const callback = new URL(callbackUrl);
  callback.searchParams.set('token', callbackToken);
  return { consumerKey, consumerSecret, shortcode, passkey, callbackUrl: callback.toString() };
}

export async function accessToken() {
  const { consumerKey, consumerSecret } = config();
  const auth = Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64');
  const response = await fetch(`${BASE_URL}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${auth}` }, cache: 'no-store'
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error('mpesa_auth_failed');
  return data.access_token as string;
}

export async function initiateStkPush(input: { phone: string; amount: number; accountReference: string; description: string }) {
  const { shortcode, passkey, callbackUrl } = config();
  const token = await accessToken();
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  const timestamp = `${part('year')}${part('month')}${part('day')}${part('hour')}${part('minute')}${part('second')}`;
  const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
  const response = await fetch(`${BASE_URL}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({
      BusinessShortCode: shortcode, Password: password, Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline', Amount: Math.max(1, Math.round(input.amount)),
      PartyA: input.phone, PartyB: shortcode, PhoneNumber: input.phone,
      CallBackURL: callbackUrl, AccountReference: input.accountReference.slice(0, 12),
      TransactionDesc: input.description.slice(0, 13)
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ResponseCode !== '0' || !data.CheckoutRequestID) {
    throw new Error(data.errorMessage || data.ResponseDescription || 'mpesa_stk_failed');
  }
  return data as { MerchantRequestID: string; CheckoutRequestID: string; ResponseDescription: string };
}
