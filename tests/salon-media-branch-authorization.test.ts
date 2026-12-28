import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const upload = readFileSync('app/api/v1/salon/manage/media/route.ts', 'utf8');
const mutate = readFileSync('app/api/v1/salon/manage/media/[id]/route.ts', 'utf8');
const writer = readFileSync('supabase/migrations/20261220123455_salon_media_branch_scoped_writer_v1.sql', 'utf8');
const writerGuard = readFileSync('supabase/migrations/20261220123639_salon_media_writer_null_target_guard_v1.sql', 'utf8');

describe('salon media branch authorization', () => {
  it('restricts salon-wide gallery upload, edit and deletion to owner/admin sessions', () => {
    expect(upload).toContain("target === 'gallery' && g.s.role !== 'admin'");
    expect(mutate).toContain("if (g.s.role !== 'admin') return fail(403, 'salon_wide_media_admin_required'");
    expect(mutate).toContain("target === 'gallery'");
  });

  it('checks active assigned-branch scope for service and staff media', () => {
    for (const source of [upload, mutate]) {
      expect(source).toContain('session.branchIds.includes(branchId)');
      expect(source).toContain(".eq('salon_id', session.salonId)");
      expect(source).toContain(".eq('active', true)");
      expect(source).toContain("session.role === 'admin'");
    }
    expect(upload).toContain("select('image_path,branch_id')");
    expect(upload).toContain("select('photo_path,branch_id')");
    expect(mutate).toContain("select('image_path,branch_id')");
    expect(mutate).toContain("select('photo_path,branch_id')");
  });

  it('rechecks branch_id on writes to prevent target reassignment races', () => {
    expect(upload).toContain("rpc('set_salon_media_target_for_actor'");
    expect(mutate).toContain("rpc('set_salon_media_target_for_actor'");
    expect(writer).toContain("m.role in ('owner','admin','manager')");
    expect(writer).toContain("ba.user_id = p_actor");
    expect(writer).toContain('ba.active');
    expect(writer).toContain('for share of b, ba');
    expect(writer).toContain('for update');
    expect(writer).toContain('branch_scope_required');
    expect(writer).toContain('set image_path = p_path');
    expect(writer).toContain('set photo_path = p_path');
    expect(writer).toContain("revoke all on function public.set_salon_media_target_for_actor(uuid,uuid,text,uuid,text) from public,anon,authenticated");
    expect(writer).toContain('to service_role');
    expect(writerGuard).toContain('p_target is null or p_target not in');
    expect(writerGuard).toMatch(/set\\s+search_path\\s*=\\s*''/i);
    expect(upload).toContain(".eq('salon_id', g.s.salonId)");
    expect(mutate).toContain(".eq('salon_id', g.s.salonId)");
  });
});
