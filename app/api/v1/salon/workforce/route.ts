import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['clock_in','clock_out','break_start','break_end']) }),
  z.object({ action: z.literal('overtime_request'), minutes: z.number().int().min(1).max(720), reason: z.string().trim().min(8).max(500), timeEntryId: z.string().uuid().optional() }),
  z.object({ action: z.literal('overtime_review'), requestId: z.string().uuid(), decision: z.enum(['approved','rejected','needs_admin_approval']), note: z.string().trim().max(500).default('') }),
  z.object({ action: z.enum(['tip_reconcile','tip_payout']), tipId: z.string().uuid() }),
  z.object({ action: z.enum(['commission_approve','commission_paid']), commissionId: z.string().uuid() })
]);

export async function POST(req: Request) {
  const g = await authed();
  if ('res' in g) return g.res;
  const body = actionSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid', 'Invalid workforce action.');
  const db = admin();
  if (body.data.action === 'clock_in' || body.data.action === 'clock_out' || body.data.action === 'break_start' || body.data.action === 'break_end') {
    if (g.s.role !== 'staff') return fail(403, 'forbidden', 'Only a stylist can clock their own shift from this screen.');
    const { data, error } = await db.rpc('record_staff_time_for_salon', {
      p_actor: g.s.userId, p_salon: g.s.salonId, p_staff: g.s.userId,
      p_branch: g.s.branchId, p_action: body.data.action, p_reason: null
    });
    if (error) return dbFail(error);
    return ok({ id: data, action: body.data.action });
  }
  if (body.data.action === 'overtime_request') {
    if (g.s.role !== 'staff') return fail(403, 'forbidden', 'Overtime requests must be submitted by the staff member.');
    const { data, error } = await db.rpc('submit_staff_overtime_for_salon', {
      p_actor: g.s.userId, p_salon: g.s.salonId, p_branch: g.s.branchId,
      p_minutes: body.data.minutes, p_reason: body.data.reason, p_time_entry: body.data.timeEntryId ?? null
    });
    if (error) return dbFail(error);
    return ok({ id: data, status: 'pending' });
  }
  if (body.data.action === 'tip_reconcile' || body.data.action === 'tip_payout') {
    if (!['manager','admin'].includes(g.s.role)) return fail(403,'forbidden','Only management can reconcile tips.');
    if (body.data.action === 'tip_payout' && g.s.role !== 'admin') return fail(403,'forbidden','Only an admin can record a tip payout.');
    const {data:tip,error:tipError}=await db.from('appointment_tips').select('id,branch_id,staff_id,status').eq('id',body.data.tipId).eq('salon_id',g.s.salonId).maybeSingle();
    if(tipError)return dbFail(tipError);if(!tip)return fail(404,'not_found','Tip record not found.');
    if(g.s.role==='manager'&&!g.s.branchIds.includes(tip.branch_id))return fail(403,'branch_forbidden','This tip belongs to another branch.');
    const expected=body.data.action==='tip_reconcile'?'pending':'reconciled';
    if(tip.status!==expected)return fail(409,'invalid_transition','Tip is not in the expected state.');
    const patch=body.data.action==='tip_reconcile'?{status:'reconciled',reconciled_by:g.s.userId,reconciled_at:new Date().toISOString()}:{status:'paid_out',paid_out_at:new Date().toISOString()};
    const {error:updateError}=await db.from('appointment_tips').update(patch).eq('id',tip.id).eq('salon_id',g.s.salonId);
    if(updateError)return dbFail(updateError);
    await db.from('notifications').insert({user_id:tip.staff_id,salon_id:g.s.salonId,title:'Tip record updated',body:body.data.action==='tip_reconcile'?'Your reported tip has been reconciled.':'Your reconciled tip has been marked as paid out.'});
    await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'tip.'+body.data.action,entity:'appointment_tip',entity_id:tip.id,meta:{branch_id:tip.branch_id,staff_id:tip.staff_id}});
    return ok({id:tip.id,status:patch.status});
  }
  if (body.data.action === 'commission_approve' || body.data.action === 'commission_paid') {
    if (!['manager','admin'].includes(g.s.role)) return fail(403,'forbidden','Only management can approve commission records.');
    if (body.data.action === 'commission_paid' && g.s.role !== 'admin') return fail(403,'forbidden','Only an admin can record commission payout.');
    const {data:entry,error:entryError}=await db.from('staff_commission_ledger').select('id,branch_id,staff_id,status').eq('id',body.data.commissionId).eq('salon_id',g.s.salonId).maybeSingle();
    if(entryError)return dbFail(entryError);if(!entry)return fail(404,'not_found','Commission record not found.');
    if(g.s.role==='manager'&&!g.s.branchIds.includes(entry.branch_id))return fail(403,'branch_forbidden','This commission belongs to another branch.');
    const expected=body.data.action==='commission_approve'?'accrued':'approved';
    if(entry.status!==expected)return fail(409,'invalid_transition','Commission is not in the expected state.');
    const patch=body.data.action==='commission_approve'?{status:'approved',approved_by:g.s.userId}:{status:'paid',paid_at:new Date().toISOString()};
    const {error:updateError}=await db.from('staff_commission_ledger').update(patch).eq('id',entry.id).eq('salon_id',g.s.salonId);
    if(updateError)return dbFail(updateError);
    await db.from('notifications').insert({user_id:entry.staff_id,salon_id:g.s.salonId,title:'Commission record updated',body:body.data.action==='commission_approve'?'Your commission has been approved.':'Your approved commission has been marked as paid.'});
    await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'commission.'+body.data.action,entity:'staff_commission_ledger',entity_id:entry.id,meta:{branch_id:entry.branch_id,staff_id:entry.staff_id}});
    return ok({id:entry.id,status:patch.status});
  }
  if (body.data.action !== 'overtime_review') return fail(400,'invalid_action','Unsupported workforce action.');
  if (!['manager','admin'].includes(g.s.role)) return fail(403, 'forbidden', 'Only managers or admins can review overtime.');
  const { error } = await db.rpc('review_staff_overtime_for_salon', {
    p_actor: g.s.userId, p_salon: g.s.salonId, p_request: body.data.requestId,
    p_decision: body.data.decision, p_note: body.data.note
  });
  if (error) return dbFail(error);
  return ok({ id: body.data.requestId, status: body.data.decision });
}
