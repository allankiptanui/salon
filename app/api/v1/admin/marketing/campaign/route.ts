import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { guard, ok, fail } from '@/lib/api';
import { sendSalonEmail, escapeEmailHtml } from '@/lib/email';
import { appUrl, createUnsubscribeToken } from '@/lib/marketing';

const schema = z.object({
  subject: z.string().trim().min(3).max(120),
  text: z.string().trim().min(10).max(10000),
  html: z.string().trim().max(30000).optional(),
  audience: z.enum(['all','customers']).default('all')
});

export async function POST(req: Request) {
  const g = await guard('user:manage', { limit: 3 });
  if ('res' in g) return g.res;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_campaign', 'Check the subject and message.');

  const db = admin();
  const { data: subscribers, error } = await db.from('marketing_subscribers')
    .select('id,email').eq('status','subscribed').order('created_at',{ascending:true}).limit(5000);
  if (error) return fail(500,'server_error','Could not load subscribers.');
  const { data: suppressions } = await db.from('email_suppressions').select('email');
  const blocked = new Set((suppressions ?? []).map((x) => x.email.toLowerCase()));
  const eligible = (subscribers ?? []).filter((x) => !blocked.has(x.email.toLowerCase()));
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!baseUrl) return fail(500,'configuration_error','NEXT_PUBLIC_SITE_URL is required.');

  let sent = 0, skipped = 0;
  for (const subscriber of eligible) {
    const token = createUnsubscribeToken(subscriber.id);
    const unsubscribeUrl = appUrl(`/api/marketing/unsubscribe?token=${encodeURIComponent(token)}`);
    const text = `${parsed.data.text}\n\nUnsubscribe: ${unsubscribeUrl}`;
    const htmlBody = parsed.data.html ?? `<p>${escapeEmailHtml(parsed.data.text).replace(/\n/g,'<br>')}</p>`;
    const html = `${htmlBody}<hr><p style="font-size:12px;color:#666">You are receiving marketing emails because you confirmed a subscription to Lilland Salon. <a href="${unsubscribeUrl}">Unsubscribe</a>.</p>`;
    await sendSalonEmail({
      to: subscriber.email, subject: parsed.data.subject, text, html,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      }
    });
    sent++;
  }
  await db.from('audit_logs').insert({
    actor_id:g.s.userId, action:'marketing.campaign', entity:'email_campaign',
    meta:{sent,skipped,audience:parsed.data.audience,subject:parsed.data.subject}
  });
  return ok({ sent, skipped, message:'Campaign send attempts completed.' });
}
