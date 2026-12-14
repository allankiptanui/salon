import { randomUUID } from 'node:crypto';

export async function sendGuestAccountInvitation(email: string, actionLink: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) return { configured: false as const, delivered: false as const };
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID()
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: 'Complete your Lilland Salon customer account',
      text: [
        'Your Lilland Salon appointment is saved.',
        '',
        'Verify your email and finish setting up your customer account using this secure link:',
        actionLink,
        '',
        'After verification, choose your account password. Your guest appointment will then be linked to your account.',
        'If you did not make this booking, you can ignore this email.'
      ].join('\\n'),
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#21382d;max-width:560px;margin:auto"><h1 style="color:#174a35">Lilland Salon</h1><h2>Complete your customer account</h2><p>Your appointment is saved. Verify your email to finish setting up your customer account and claim your booking.</p><p style="margin:28px 0"><a href="${actionLink}" style="background:#174a35;color:#fff;padding:14px 22px;border-radius:8px;text-decoration:none">Verify email and continue</a></p><p>After verification, you will choose your password. Your booking will be linked once account setup is complete.</p><p>If you did not make this booking, you can ignore this email.</p></div>`
    })
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    console.error('[guest-account-email] Resend delivery failed:', response.status, payload?.message ?? 'unknown');
    return { configured: true as const, delivered: false as const };
  }
  return { configured: true as const, delivered: true as const };
}
