import { createHash, randomBytes } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await authed(30);
  if ('res' in g) return g.res;
  if (!['manager','admin'].includes(g.s.role)) return fail(403, 'forbidden', 'Only managers and administrators can manage branch QR codes.');
  const { id } = await ctx.params;
  if (!g.s.branchIds.includes(id)) return fail(403, 'branch_forbidden', 'You cannot manage this branch.');
  const { data, error } = await admin().from('branch_checkin_qr')
    .select('id,active,created_at,revoked_at')
    .eq('salon_id', g.s.salonId).eq('branch_id', id).eq('active', true).is('revoked_at', null).maybeSingle();
  if (error) return dbFail(error);
  return ok(data);
}

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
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
  const now = new Date().toISOString();
  const { error: revokeError } = await db.from('branch_checkin_qr')
    .update({ active: false, revoked_at: now }).eq('salon_id', g.s.salonId).eq('branch_id', id).eq('active', true);
  if (revokeError) return dbFail(revokeError);
  const { error: insertError } = await db.from('branch_checkin_qr').insert({
    salon_id: g.s.salonId, branch_id: id, token_hash: sha256(token), active: true, created_by: g.s.userId
  });
  if (insertError) return dbFail(insertError);
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || new URL(_req.url).origin;
  const checkInUrl = new URL(`/check-in/${token}`, baseUrl).toString();
  await db.from('audit_logs').insert({
    actor_id: g.s.userId, salon_id: g.s.salonId, action: 'branch.checkin_qr_rotated',
    entity: 'branch_checkin_qr', meta: { branch_id: id }
  });
  return ok({ checkInUrl, tokenCreatedAt: now }, 201);
}
