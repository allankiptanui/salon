export type ProviderSubmissionResult =
  | { configured: false }
  | { configured: true; ok: true; reference?: string }
  | { configured: true; ok: false; ambiguous?: boolean };

type ResendEmailInput = { to: string; subject: string; text: string; idempotencyKey: string };

export async function sendResendEmail(input: ResendEmailInput): Promise<ProviderSubmissionResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) return { configured: false };
  if (apiKey === 'mailpit-test-only') {
    if (process.env.NODE_ENV === 'production') return { configured: false };
    try {
      const { sendMailpitTestEmail } = await import('./mailpit-test-transport');
      const result = await sendMailpitTestEmail({ to: input.to, from, subject: input.subject, text: input.text });
      return result.accepted
        ? { configured: true, ok: true, reference: `mailpit:${input.idempotencyKey}` }
        : { configured: true, ok: false };
    } catch {
      return { configured: true, ok: false };
    }
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': input.idempotencyKey
      },
      body: JSON.stringify({ from, to: input.to, subject: input.subject, text: input.text }),
      signal: AbortSignal.timeout(15_000)
    });
    const data = await response.json().catch(() => ({})) as { id?: unknown };
    return response.ok
      ? { configured: true, ok: true, reference: typeof data.id === 'string' ? data.id : undefined }
      : { configured: true, ok: false, ambiguous: response.status >= 500 };
  } catch {
    // Resend's stable idempotency key makes retrying a lost response safe.
    return { configured: true, ok: false };
  }
}

function normalizePhone(value: string) {
  const digits = value.replace(/[^0-9+]/g, '');
  return digits.startsWith('+') ? digits : `+${digits.replace(/^0/, '254')}`;
}

export async function sendTwilioMessage(
  channel: 'sms' | 'whatsapp', toValue: string, title: string, body: string
): Promise<ProviderSubmissionResult> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = channel === 'sms' ? process.env.TWILIO_SMS_FROM : process.env.TWILIO_WHATSAPP_FROM;
  const whatsappTemplate = process.env.TWILIO_WHATSAPP_TEMPLATE_SID;
  if (!sid || !token || !from || (channel === 'whatsapp' && !whatsappTemplate)) return { configured: false };

  const to = channel === 'whatsapp' ? `whatsapp:${normalizePhone(toValue)}` : normalizePhone(toValue);
  const form = new URLSearchParams({ From: from, To: to });
  if (channel === 'whatsapp') {
    form.set('ContentSid', whatsappTemplate!);
    form.set('ContentVariables', JSON.stringify({ '1': title, '2': body ?? '' }));
  } else {
    form.set('Body', `${title}\n\n${body ?? ''}`.slice(0, 1500));
  }
  if (process.env.TWILIO_STATUS_CALLBACK_URL) form.set('StatusCallback', process.env.TWILIO_STATUS_CALLBACK_URL);

  try {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: form,
      signal: AbortSignal.timeout(15_000)
    });
    const data = await response.json().catch(() => ({})) as { sid?: unknown };
    return response.ok
      ? { configured: true, ok: true, reference: typeof data.sid === 'string' ? data.sid : undefined }
      : { configured: true, ok: false, ambiguous: response.status >= 500 };
  } catch {
    // Twilio lacks an equivalent idempotency key; park unknown outcomes to avoid duplicate sends.
    return { configured: true, ok: false, ambiguous: true };
  }
}
