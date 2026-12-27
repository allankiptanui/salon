import { NextResponse } from 'next/server';
import { admin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OBJECT_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const IMAGE_EXT = /\.(?:jpe?g|png|webp)$/i;
const VIDEO_EXT = /\.(?:mp4|webm)$/i;

export async function GET(_request: Request, { params }: Props) {
  const { id } = await params;
  if (!UUID.test(id)) return new NextResponse('Not found', { status: 404 });

  try {
    const db = admin();
    const { data: item, error: itemError } = await db.from('professional_portfolio_items')
      .select('id,provider_account_id,professional_profile_id,media_path,media_kind,visibility,moderation_status,consent_confirmed')
      .eq('id', id).maybeSingle();
    if (itemError || !item || item.visibility !== 'public' ||
        item.moderation_status !== 'approved' || !item.consent_confirmed) {
      return new NextResponse('Not found', { status: 404 });
    }

    const [{ data: profile, error: profileError }, { data: account, error: accountError }] = await Promise.all([
      db.from('professional_profiles')
        .select('id,user_id,provider_account_id,publication_status,discoverable')
        .eq('id', item.professional_profile_id).eq('provider_account_id', item.provider_account_id).maybeSingle(),
      db.from('provider_accounts').select('id,provider_type,status')
        .eq('id', item.provider_account_id).maybeSingle()
    ]);
    if (profileError || accountError || !profile || !account ||
        profile.publication_status !== 'published' || !profile.discoverable ||
        account.provider_type !== 'independent' || account.status !== 'active') {
      return new NextResponse('Not found', { status: 404 });
    }

    const [{ data: owner, error: ownerError }, { count, error: serviceError }] = await Promise.all([
      db.from('profiles').select('id').eq('id', profile.user_id)
        .is('suspended_at', null).is('deleted_at', null).maybeSingle(),
      db.from('independent_services').select('id', { count: 'exact', head: true })
        .eq('provider_account_id', item.provider_account_id)
        .eq('professional_profile_id', item.professional_profile_id)
        .eq('active', true).eq('publication_status', 'published')
    ]);
    if (ownerError || serviceError || !owner || !count) return new NextResponse('Not found', { status: 404 });

    // Never sign a database-supplied arbitrary object key. The object must be a
    // single media filename beneath this exact provider/profile directory.
    const prefix = `${item.provider_account_id}/${item.professional_profile_id}/`;
    const path = item.media_path;
    const filename = typeof path === 'string' && path.startsWith(prefix) ? path.slice(prefix.length) : '';
    const validKind = item.media_kind === 'image'
      ? IMAGE_EXT.test(filename)
      : item.media_kind === 'video' && VIDEO_EXT.test(filename);
    if (!filename || filename.includes('/') || filename.includes('..') ||
        !OBJECT_NAME.test(filename) || !validKind) {
      return new NextResponse('Media unavailable', { status: 404 });
    }

    const { data: signed, error: signError } = await db.storage
      .from('professional-portfolio').createSignedUrl(path, 300);
    if (signError || !signed?.signedUrl) return new NextResponse('Media unavailable', { status: 404 });
    return NextResponse.redirect(signed.signedUrl, {
      status: 302,
      headers: { 'Cache-Control': 'private, no-store, max-age=0', 'Referrer-Policy': 'no-referrer' }
    });
  } catch {
    return new NextResponse('Media service unavailable', { status: 503 });
  }
}
