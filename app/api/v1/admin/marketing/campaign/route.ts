import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { guard, ok, fail } from '@/lib/api';
import { sendSalonEmail, escapeEmailHtml } from '@/lib/email';
import { appUrl, createUnsubscribeToken } from '@/lib/marketing';

const schema = z.object({
  subject: z.string().trim().min(3).max(120),
  text: z.string().trim().min(10).max(10000),
  html: z.string().trim().max(30000).optional(),
  offset: z.number().int().min(0).max(1000000).default(0)
});

export async function POST(req: Request) {
  const g = await guard('user:manage', { limit: 3 });
  if ('res' in g) return g.res;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid_campaign', 'Check the subject and message.');

  const db = admin();
  const { data: settings } = await db.from('salon_settings').select('key,value').in('key',['salon_name','salon_address']);
  const setting = Object.fromEntries((settings ?? []).map((item) => [item.key,item.value]));
  const salonName = String(setting.salon_name || 'Lilland Salon');
  const salonAddress = String(setting.salon_address || '').trim();
  if (!salonAddress) return fail(400,'missing_salon_address','Set the salon postal address in admin settings before sending marketing emails.');
  if (!process.env.NEXT_PUBLIC_SITE_URL) return fail(500,'configuration_error','NEXT_PUBLIC_SITE_URL is required.');

  const { data: subscribers, error } = await db.from('marketing_subscribers')
    .select('id,email').eq('status','subscribed').order('created_at',{ascending:true}).range(parsed.data.offset, parsed.data.offset + 99);
  if (error) return fail(500,'server_error','Could not load subscribers.');

  let sent = 0, skipped = 0;
  for (const subscriber of subscribers ?? []) {
    const token = createUnsubscribeToken(subscriber.id);
    const unsubscribeUrl = appUrl(`/api/marketing/unsubscribe?token=${encodeURIComponent(token)}`);
    const text = `${parsed.data.text}\n\nUnsubscribe: ${unsubscribeUrl}\n\n${salonName}\n${salonAddress}`;
    const htmlBody = parsed.data.html ?? `<p>${escapeEmailHtml(parsed.data.text).replace(/\n/g,'<br>')}</p>`;
    const html = `${htmlBody}<hr><p style="font-size:12px;color:#666">You are receiving marketing emails because you confirmed a subscription to ${escapeEmailHtml(salonName)}. <a href="${unsubscribeUrl}">Unsubscribe</a>.</p><p style="font-size:12px;color:#666">${escapeEmailHtml(salonName)} · ${escapeEmailHtml(salonAddress)}</p>`;
    const deliveredToProvider = await sendSalonEmail({
      to: subscriber.email, subject: parsed.data.subject, text, html,
      marketingSubscriberId: subscriber.id,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      }
    });
    if (deliveredToProvider) sent++; else skipped++;
  }
  await db.from('audit_logs').insert({
    actor_id:g.s.userId, action:'marketing.campaign', entity:'email_campaign',
    meta:{sent,skipped,offset:parsed.data.offset,subject:parsed.data.subject}
  });
  const nextOffset = (subscribers?.length ?? 0) === 100 ? parsed.data.offset + 100 : null;
  return ok({ sent, skipped, nextOffset, message: nextOffset === null ? 'Campaign batch completed.' : 'Batch completed. Submit the next offset to continue.' });
}
