import { NextResponse } from 'next/server';
import { admin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string; kind: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IMAGE_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:jpe?g|png|webp)$/i;

export async function GET(_request: Request, { params }: Props) {
  const { id, kind } = await params;
  if (!UUID.test(id) || !['avatar', 'cover'].includes(kind)) {
    return new NextResponse('Not found', { status: 404 });
  }

  try {
    const db = admin();
    const { data: profile } = await db.from('professional_profiles')
      .select('id,user_id,provider_account_id,avatar_path,cover_path,publication_status,discoverable')
      .eq('id', id).maybeSingle();
    if (!profile || profile.publication_status !== 'published' || !profile.discoverable) {
      return new NextResponse('Not found', { status: 404 });
    }

    const [{ data: account }, { data: ownerProfile }, { count }] = await Promise.all([
      db.from('profiles').select('id,suspended_at,deleted_at').eq('id', profile.user_id).maybeSingle(),
      db.from('provider_accounts').select('id,provider_type,status')
        .eq('id', profile.provider_account_id).maybeSingle(),
      db.from('independent_services').select('id', { count: 'exact', head: true })
        .eq('provider_account_id', profile.provider_account_id).eq('professional_profile_id', id)
        .eq('active', true).eq('publication_status', 'published')
    ]);
    if (!ownerProfile || ownerProfile.suspended_at || ownerProfile.deleted_at || !account || account.provider_type !== 'independent' || account.status !== 'active' || !count) {
      return new NextResponse('Not found', { status: 404 });
    }

    const path = kind === 'avatar' ? profile.avatar_path : profile.cover_path;
    // Profile artwork must live in the portfolio bucket under this exact provider/profile.
    // This excludes verification documents and prevents signing arbitrary object paths.
    const prefix = `${profile.provider_account_id}/${profile.id}/`;
    if (typeof path !== 'string' || !path.startsWith(prefix) || !IMAGE_PATH.test(path)) {
      return new NextResponse('Media unavailable', { status: 404 });
    }

    const { data, error } = await db.storage.from('professional-portfolio').createSignedUrl(path, 300);
    if (error || !data?.signedUrl) return new NextResponse('Media unavailable', { status: 404 });
    return NextResponse.redirect(data.signedUrl, {
      status: 302,
      headers: { 'Cache-Control': 'private, no-store, max-age=0', 'Referrer-Policy': 'no-referrer' }
    });
  } catch {
    return new NextResponse('Media service unavailable', { status: 503 });
  }
}
