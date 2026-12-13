import { createHash, randomBytes } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { decryptCheckinQrToken, encryptCheckinQrToken } from '@/lib/salon/checkin-qr-token';
import { fail, ok, authed, dbFail } from '@/lib/api';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await authed(30);
  if ('res' in g) return g.res;
  if (!['manager','admin'].includes(g.s.role)) return fail(403, 'forbidden', 'Only managers and administrators can manage branch QR codes.');
  const { id } = await ctx.params;
  if (!g.s.branchIds.includes(id)) return fail(403, 'branch_forbidden', 'You cannot manage this branch.');
  const { data, error } = await admin().from('branch_checkin_qr')
    .select('id,active,created_at,revoked_at,token_ciphertext,token_iv,token_tag')
    .eq('salon_id', g.s.salonId).eq('branch_id', id).eq('active', true).is('revoked_at', null).maybeSingle();
  if (error) return dbFail(error);
  if (!data) return ok(null);
  if (!data.token_ciphertext || !data.token_iv || !data.token_tag) {
    return ok({ id: data.id, active: true, createdAt: data.created_at, recoverable: false, needsRotation: true });
  }
  try {
    const token = decryptCheckinQrToken({
      token_ciphertext: data.token_ciphertext,
      token_iv: data.token_iv,
      token_tag: data.token_tag
    });
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || new URL(_req.url).origin;
    return ok({
      id: data.id, active: true, createdAt: data.created_at, recoverable: true,
      checkInUrl: new URL(`/check-in/${token}`, baseUrl).toString()
    });
  } catch (cause) {
    console.error('[branch-checkin-qr] token decryption failed:', cause);
    return fail(500, 'qr_recovery_failed', 'The saved QR credential could not be recovered. Rotate it once and replace the printed code.');
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await authed(10);
  if ('res' in g) return g.res;
  if (!['manager','admin'].includes(g.s.role)) return fail(403, 'forbidden', 'Only managers and administrators can rotate branch QR codes.');
  const { id } = await ctx.params;
  if (!g.s.branchIds.includes(id)) return fail(403, 'branch_forbidden', 'You cannot manage this branch.');
  const db = admin();
  const { data: branch, error: branchError } = await db.from('salon_branches')
    .select('id').eq('id', id).eq('salon_id', g.s.salonId).eq('active', true).maybeSingle();
  if (branchError) return dbFail(branchError);
  if (!branch) return fail(404, 'branch_not_found', 'Branch not found.');
  const token = randomBytes(32).toString('base64url');
  const encrypted = encryptCheckinQrToken(token);
  const { data: createdAt, error: rotateError } = await db.rpc('rotate_branch_checkin_qr', {
    p_actor: g.s.userId,
    p_salon: g.s.salonId,
    p_branch: id,
    p_token_hash: sha256(token),
    p_token_ciphertext: encrypted.tokenCiphertext,
    p_token_iv: encrypted.tokenIv,
    p_token_tag: encrypted.tokenTag
  });
  if (rotateError) {
    if (String(rotateError.message ?? '').includes('forbidden')) return fail(403, 'branch_forbidden', 'You cannot manage this branch.');
    return dbFail(rotateError);
  }
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
  const checkInUrl = new URL(`/check-in/${token}`, baseUrl).toString();
  return ok({ checkInUrl, tokenCreatedAt: createdAt, recoverable: true }, 201);
}
