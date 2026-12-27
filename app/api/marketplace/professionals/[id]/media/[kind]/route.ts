import { NextResponse } from 'next/server';
import { admin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string; kind: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IMAGE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}\.(?:jpe?g|png|webp)$/i;

export async function GET(_request: Request, { params }: Props) {
  const { id, kind } = await params;
  if (!UUID.test(id) || !['avatar', 'cover'].includes(kind)) {
    return new NextResponse('Not found', { status: 404 });
  }

  try {
    const db = admin();
    const { data: profile, error: profileError } = await db.from('professional_profiles')
      .select('id,user_id,provider_account_id,avatar_path,cover_path,publication_status,discoverable')
      .eq('id', id).maybeSingle();
    if (profileError || !profile || profile.publication_status !== 'published' || !profile.discoverable) {
      return new NextResponse('Not found', { status: 404 });
    }

    const [{ data: account, error: accountError }, { data: owner, error: ownerError }, { count, error: serviceError }] = await Promise.all([
      db.from('provider_accounts').select('id,provider_type,status')
        .eq('id', profile.provider_account_id).maybeSingle(),
      db.from('profiles').select('id').eq('id', profile.user_id)
        .is('suspended_at', null).is('deleted_at', null).maybeSingle(),
      db.from('independent_services').select('id', { count: 'exact', head: true })
        .eq('provider_account_id', profile.provider_account_id).eq('professional_profile_id', id)
        .eq('active', true).eq('publication_status', 'published')
    ]);
    if (accountError || ownerError || serviceError || !account || !owner ||
        account.provider_type !== 'independent' || account.status !== 'active' || !count) {
      return new NextResponse('Not found', { status: 404 });
    }

    const path = kind === 'avatar' ? profile.avatar_path : profile.cover_path;
    const prefix = `${profile.provider_account_id}/${profile.id}/`;
    const filename = typeof path === 'string' && path.startsWith(prefix) ? path.slice(prefix.length) : '';
    if (!filename || filename.includes('/') || filename.includes('..') || !IMAGE_NAME.test(filename)) {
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
