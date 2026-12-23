import { NextResponse } from 'next/server';
import { admin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Props) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return new NextResponse('Not found', { status: 404 });
  }

  try {
    const db = admin();
    const { data: item } = await db.from('professional_portfolio_items')
      .select('id,provider_account_id,professional_profile_id,media_path,visibility,moderation_status,consent_confirmed')
      .eq('id', id).maybeSingle();
    if (!item || item.visibility !== 'public' || item.moderation_status !== 'approved' || !item.consent_confirmed) {
      return new NextResponse('Not found', { status: 404 });
    }

    const { data: profile } = await db.from('professional_profiles')
      .select('id,user_id,provider_account_id,publication_status,discoverable')
      .eq('id', item.professional_profile_id)
      .eq('provider_account_id', item.provider_account_id)
      .maybeSingle();
    if (!profile || profile.publication_status !== 'published' || !profile.discoverable) {
      return new NextResponse('Not found', { status: 404 });
    }

    const [{ data: ownerProfile }, { data: account }, { count }] = await Promise.all([
      db.from('profiles').select('id,suspended_at,deleted_at')
        .eq('id', profile.user_id).maybeSingle(),
      db.from('provider_accounts').select('id,provider_type,status')
        .eq('id', item.provider_account_id).maybeSingle(),
      db.from('independent_services').select('id', { count: 'exact', head: true })
        .eq('provider_account_id', item.provider_account_id)
        .eq('professional_profile_id', item.professional_profile_id)
        .eq('active', true).eq('publication_status', 'published')
    ]);

    if (!ownerProfile || ownerProfile.suspended_at || ownerProfile.deleted_at ||
        !account || account.provider_type !== 'independent' || account.status !== 'active' || !count) {
      return new NextResponse('Not found', { status: 404 });
    }

    const { data: signed, error } = await db.storage.from('professional-portfolio').createSignedUrl(item.media_path, 300);
    if (error || !signed?.signedUrl) return new NextResponse('Media unavailable', { status: 404 });
    return NextResponse.redirect(signed.signedUrl, { status: 302, headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
  } catch {
    return new NextResponse('Media service unavailable', { status: 503 });
  }
}
