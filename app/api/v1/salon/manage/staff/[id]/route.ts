import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';
import { staffBody } from '@/lib/salon-schemas';

// Replace a stylist's active flag, services and weekly hours atomically (database function checks the actor's role).
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('staff:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Bad id.');
  const b = staffBody.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid_hours', 'Working hours are invalid (end must be after start).');
  const db = admin();
  const [{ data: staff, error: staffError }, { data: previousLinks, error: linksError }] = await Promise.all([
    db.from('staff_profiles').select('branch_id').eq('salon_id',g.s.salonId).eq('user_id',id).maybeSingle(),
    db.from('staff_services').select('service_id').eq('salon_id',g.s.salonId).eq('staff_id',id)
  ]);
  if (staffError || linksError) return dbFail(staffError ?? linksError);
  if (!staff) return fail(404,'not_found','Stylist not found.');
  const before = new Set((previousLinks ?? []).map((x:any)=>x.service_id));
  const after = new Set(b.data.serviceIds);
  const added = [...after].filter(x=>!before.has(x));
  const revoked = [...before].filter(x=>!after.has(x));
  if ((added.length || revoked.length) && (b.data.serviceChangeReason ?? '').trim().length < 8) {
    return fail(400,'invalid_reason','Provide a short reason whenever service access is added or revoked.');
  }
  const { error } = await db.rpc('manage_staff_for_salon', {
    p_actor: g.s.userId, p_salon: g.s.salonId, p_staff: id, p_active: b.data.active, p_services: b.data.serviceIds, p_hours: b.data.hours
  });
  if (error) return dbFail(error);
  if (added.length || revoked.length) {
    const reason = b.data.serviceChangeReason!.trim();
    const changes = [...added.map(service_id=>({service_id,change_type:'assigned'})),...revoked.map(service_id=>({service_id,change_type:'revoked'}))];
    const { data: serviceRows } = await db.from('salon_services').select('id,name').eq('salon_id',g.s.salonId).in('id',[...added,...revoked]);
    const names = new Map((serviceRows ?? []).map((x:any)=>[x.id,x.name]));
    const { error: historyError } = await db.from('staff_service_changes').insert(changes.map(c=>({
      salon_id:g.s.salonId,branch_id:staff.branch_id,staff_id:id,service_id:c.service_id,
      change_type:c.change_type,reason,changed_by:g.s.userId
    })));
    if (historyError) return dbFail(historyError);
    const notices = changes.map(c=>({
      user_id:id,salon_id:g.s.salonId,
      title:c.change_type==='assigned'?'New service assigned':'Service access updated',
      body:`${names.get(c.service_id) ?? 'A service'} was ${c.change_type==='assigned'?'added to':'removed from'} your service list. Reason: ${reason}`
    }));
    const { data: managers } = await db.from('salon_branch_assignments').select('user_id')
      .eq('salon_id',g.s.salonId).eq('branch_id',staff.branch_id).eq('active',true);
    for (const m of managers ?? []) notices.push({
      user_id:m.user_id,salon_id:g.s.salonId,title:'Stylist service permissions changed',
      body:`${id===m.user_id?'A team member':'A stylist'} had service permissions updated. Reason: ${reason}`
    });
    const { error: noticeError } = await db.from('notifications').insert(notices);
    if (noticeError) console.error('[staff-service-change] notification insert failed:',noticeError.message);
    await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'staff.services.changed',entity:'staff',entity_id:id,meta:{added,revoked,reason,branch_id:staff.branch_id}});
  }
  return ok({ id, servicesAdded: added.length, servicesRevoked: revoked.length });
}

// Short public introduction shown on the website's team section (optional).
const bioBody = z.object({ bio: z.string().trim().max(240) });
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('staff:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Bad id.');
  const b = bioBody.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid', 'The introduction can be up to 240 characters.');
  const db = admin();
  const { data: staff, error: staffError } = await db.from('staff_profiles').select('user_id,branch_id')
    .eq('user_id',id).eq('salon_id',g.s.salonId).maybeSingle();
  if (staffError) return dbFail(staffError);
  if (!staff) return fail(404,'not_found','Stylist not found.');
  if (g.s.role === 'manager' && (!staff.branch_id || !g.s.branchIds.includes(staff.branch_id))) {
    return fail(403,'branch_forbidden','You can only edit stylists assigned to your branches.');
  }
  const { data, error } = await db.from('staff_profiles').update({ bio: b.data.bio || null }).eq('user_id', id).eq('salon_id', g.s.salonId).select('user_id');
  if (error) return fail(500, 'server_error', 'Could not save.');
  if (!data?.length) return fail(404, 'not_found', 'Stylist not found.');
  await admin().from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: 'staff.bio', entity: 'staff', entity_id: id });
  return ok({ id });
}
