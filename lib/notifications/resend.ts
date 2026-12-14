export type ResendSendResult =
  | { configured: false }
  | { configured: true; ok: true; reference?: string }
  | { configured: true; ok: false };

type ResendEmailInput = {
  to: string;
  from?: string;
  subject: string;
  text: string;
  idempotencyKey: string;
};

export async function sendResendEmail(input: ResendEmailInput): Promise<ResendSendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = input.from ?? process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) return { configured: false };

  // Explicit test-only switch. This branch cannot be used in production and
  // the SMTP adapter itself refuses non-loopback hosts and nonstandard ports.
  if (apiKey === 'mailpit-test-only' && process.env.NODE_ENV !== 'production') {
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
        'Idempotency-Key': input.idempotencyKey,
      },
      body: JSON.stringify({
        from,
        to: input.to,
        subject: input.subject,
        text: input.text,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = await response.json().catch(() => ({})) as { id?: unknown };
    return response.ok
      ? { configured: true, ok: true, reference: typeof data.id === 'string' ? data.id : undefined }
      : { configured: true, ok: false };
  } catch {
    // Provider/network failures must flow into the queue's retry state machine.
    return { configured: true, ok: false };
  }
}
