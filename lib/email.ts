import { admin } from '@/lib/supabase/admin';

type SendEmailInput = {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
};

/** Server-only Resend transport. Provider outages never roll back a booking. */
export async function sendSalonEmail(input: SendEmailInput): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    console.warn('[email] Resend is not configured; skipping email.');
    return;
  }

  const recipients = Array.isArray(input.to) ? input.to : [input.to];
  const normalized = recipients.map((email) => email.trim().toLowerCase());
  const { data: blocked } = await admin().from('email_suppressions').select('email').in('email', normalized);
  if (blocked?.length) {
    console.warn('[email] Suppressed recipient; skipping send.');
    return;
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from, to: input.to, subject: input.subject, text: input.text,
        ...(input.html ? { html: input.html } : {}),
        ...(input.headers ? { headers: input.headers } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error('[email] Resend request failed:', response.status, detail.slice(0, 500));
    }
  } catch (error) {
    console.error('[email] Resend request error:', error instanceof Error ? error.message : 'unknown error');
  }
}

export function escapeEmailHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char] ?? char);
}

export function salonDateTime(value: string): string {
  return new Intl.DateTimeFormat('en-KE', {
    dateStyle: 'full', timeStyle: 'short', timeZone: 'Africa/Nairobi',
  }).format(new Date(value));
}
