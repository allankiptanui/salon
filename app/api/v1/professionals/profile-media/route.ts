import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const imageTypes = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]);
const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request) {
  const db = await createClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: 'Sign in to update your profile.' }, { status: 401 });
  if (!user.email_confirmed_at) return NextResponse.json({ error: 'Verify your email before updating your professional profile.' }, { status: 403 });

  const { data: actorProfile, error: actorError } = await db.from('profiles').select('id')
    .eq('id', user.id).is('suspended_at', null).is('deleted_at', null).maybeSingle();
  if (actorError || !actorProfile) return NextResponse.json({ error: 'Active account access is required.' }, { status: 403 });

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: 'The upload request is invalid.' }, { status: 400 });
  const providerAccountId = form.get('provider_account_id');
  const profileId = form.get('professional_profile_id');
  const kind = form.get('kind');
  const file = form.get('file');
  if (typeof providerAccountId !== 'string' || !UUID.test(providerAccountId) ||
      typeof profileId !== 'string' || !UUID.test(profileId) ||
      (kind !== 'avatar' && kind !== 'cover') || !(file instanceof File)) {
    return NextResponse.json({ error: 'Choose a valid profile image and upload type.' }, { status: 400 });
  }
  const extension = imageTypes.get(file.type);
  if (!extension || file.size < 1 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'Use a JPEG, PNG or WebP image no larger than 8 MB.' }, { status: 400 });
  }

  const { data: membership, error: membershipError } = await db.from('provider_account_memberships')
    .select('id').eq('provider_account_id', providerAccountId).eq('user_id', user.id)
    .eq('role', 'owner').eq('active', true).maybeSingle();
  if (membershipError || !membership) return NextResponse.json({ error: 'Active owner access is required.' }, { status: 403 });

  const { data: account, error: accountError } = await db.from('provider_accounts')
    .select('id').eq('id', providerAccountId).eq('provider_type', 'independent').eq('status', 'active').maybeSingle();
  if (accountError || !account) return NextResponse.json({ error: 'The independent provider account is unavailable.' }, { status: 403 });

  const { data: profile, error: profileError } = await db.from('professional_profiles')
    .select('id,provider_account_id,user_id,avatar_path,cover_path')
    .eq('id', profileId).eq('provider_account_id', providerAccountId).eq('user_id', user.id).maybeSingle();
  if (profileError || !profile) return NextResponse.json({ error: 'The professional profile was not found.' }, { status: 404 });

  const path = `${providerAccountId}/${profileId}/${kind}-${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await db.storage.from('professional-portfolio').upload(path, file, {
    contentType: file.type, cacheControl: '300', upsert: false
  });
  if (uploadError) return NextResponse.json({ error: 'The image could not be uploaded. Check your connection and try again.' }, { status: 409 });

  const column = kind === 'avatar' ? 'avatar_path' : 'cover_path';
  const previousPath = kind === 'avatar' ? profile.avatar_path : profile.cover_path;
  let updateQuery = db.from('professional_profiles').update({ [column]: path })
    .eq('id', profileId).eq('provider_account_id', providerAccountId).eq('user_id', user.id);
  updateQuery = previousPath === null ? updateQuery.is(column, null) : updateQuery.eq(column, previousPath);
  const { data: updatedProfile, error: updateError } = await updateQuery.select('id').maybeSingle();
  if (updateError || !updatedProfile) {
    const { error: cleanupError } = await db.storage.from('professional-portfolio').remove([path]);
    if (cleanupError) console.error('[professional-profile-media] losing upload cleanup failed:', cleanupError.message);
    return NextResponse.json({ error: 'The profile image changed during upload. Please retry.' }, { status: 409 });
  }

  if (typeof previousPath === 'string' && previousPath.startsWith(`${providerAccountId}/${profileId}/`)) {
    const { error: cleanupError } = await db.storage.from('professional-portfolio').remove([previousPath]);
    if (cleanupError) console.error('[professional-profile-media] previous image cleanup failed:', cleanupError.message);
  }

  return NextResponse.json({ data: { kind, updated: true } });
}
