import { randomUUID } from 'node:crypto';

export async function sendGuestAccountInvitation(email: string, actionLink: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) return { configured: false as const, delivered: false as const };

  const text = [
    'Your Lilland Salon appointment is saved.',
    '',
    'Verify your email and finish setting up your customer account using this secure link:',
    actionLink,
    '',
    'After verification, choose your account password. Your guest appointment will then be linked to your account.',
    'If you did not make this booking, you can ignore this email.'
  ].join('\n');
  const html = `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#21382d;max-width:560px;margin:auto"><h1 style="color:#174a35">Lilland Salon</h1><h2>Complete your customer account</h2><p>Your appointment is saved. Verify your email to finish setting up your customer account and claim your booking.</p><p style="margin:28px 0"><a href="${actionLink}" style="background:#174a35;color:#fff;padding:14px 22px;border-radius:8px;text-decoration:none">Verify email and continue</a></p><p>After verification, you will choose your password. Your booking will be linked once account setup is complete.</p><p>If you did not make this booking, you can ignore this email.</p></div>`;

  // This transport is enabled only for the explicitly opted-in E2E runner and
  // only for a loopback Mailpit URL. Production keeps using Resend exclusively.
  const testEndpoint = process.env.GUEST_ACCOUNT_EMAIL_TEST_ENDPOINT;
  if (process.env.E2E_TEST_MODE === '1' && testEndpoint) {
    let endpoint: URL;
    try { endpoint = new URL(testEndpoint); } catch { return { configured: true as const, delivered: false as const }; }
    if (!['127.0.0.1', 'localhost', '::1'].includes(endpoint.hostname)) {
      console.error('[guest-account-email] E2E mail endpoint must be loopback.');
      return { configured: true as const, delivered: false as const };
    }
    // Mailpit's Send API expects structured addresses, not the RFC 5322
    // strings accepted by Resend. Parse the configured From header and send
    // only the documented Mailpit fields.
    const senderMatch = from.match(/^\\s*(.*?)\\s*<([^<>]+)>\\s*$/);
    const senderEmail = (senderMatch?.[2] ?? from).trim();
    const senderName = senderMatch?.[1]?.replace(/^["']|["']$/g, '').trim();
    if (!senderEmail.includes('@') || /[\\r\\n]/.test(senderEmail)) {
      console.error('[guest-account-email] Invalid E2E sender address.');
      return { configured: true as const, delivered: false as const };
    }
    const response = await fetch(new URL('/api/v1/send', endpoint.origin), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        From: { ...(senderName ? { Name: senderName } : {}), Email: senderEmail },
        To: [{ Email: email }],
        Subject: 'Complete your Lilland Salon customer account',
        Text: text,
        HTML: html
      })
    });
    if (!response.ok) {
      console.error('[guest-account-email] Mailpit E2E delivery failed:', response.status);
      return { configured: true as const, delivered: false as const };
    }
    return { configured: true as const, delivered: true as const };
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID()
    },
    body: JSON.stringify({ from, to: [email], subject: 'Complete your Lilland Salon customer account', text, html })
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    console.error('[guest-account-email] Resend delivery failed:', response.status, payload?.message ?? 'unknown');
    return { configured: true as const, delivered: false as const };
  }
  return { configured: true as const, delivered: true as const };
}
