import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';
import { settingsBody } from '@/lib/salon-schemas';

export async function PUT(req: Request) {
  const g = await guard('user:manage', { limit: 20 });
  if ('res' in g) return g.res;
  const b = settingsBody.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid_setting', 'One of the settings is out of range.');
  const { policy_reason, ...values } = b.data;
  const db = admin();
  const { data: currentRows, error: readError } = await db.from('salon_settings')
    .select('key,value').eq('salon_id',g.s.salonId).in('key',['deposit_percent','payment_hold_minutes']);
  if (readError) return dbFail(readError);
  const current = new Map((currentRows ?? []).map((r:any)=>[r.key,Number(r.value)]));
  const financialChanged = Number(current.get('deposit_percent') ?? 30) !== values.deposit_percent
    || Number(current.get('payment_hold_minutes') ?? 10) !== values.payment_hold_minutes;

  if (financialChanged && g.s.authority !== 'owner') {
    if (policy_reason.trim().length < 5) return fail(400,'policy_reason_required','Explain the payment policy change in at least five characters.');
    const { data: existing, error: existingError } = await db.from('admin_approval_requests')
      .select('id').eq('salon_id',g.s.salonId).eq('action_type','financial_policy').eq('status','pending').limit(1);
    if (existingError) return dbFail(existingError);
    if (existing?.length) return fail(409,'approval_pending','A payment policy change is already awaiting owner approval.');
    const baseValues = {
      salon_name:values.salon_name,salon_phone:values.salon_phone,salon_address:values.salon_address,
      opening_hours:values.opening_hours,lead_minutes:values.lead_minutes,cancel_hours:values.cancel_hours,manager_refund_limit:values.manager_refund_limit
    };
    const { error: baseError } = await db.rpc('save_salon_settings', {
      p_actor:g.s.userId,p_salon:g.s.salonId,p_values:Object.fromEntries(Object.entries(baseValues).map(([k,v])=>[k,String(v)]))
    });
    if (baseError) return dbFail(baseError);
    const { data: approval, error } = await db.from('admin_approval_requests').insert({
      salon_id:g.s.salonId,action_type:'financial_policy',target_type:'salon_settings',target_id:g.s.salonId,
      requested_by:g.s.userId,reason:policy_reason.trim(),
      payload:{deposit_percent:values.deposit_percent,payment_hold_minutes:values.payment_hold_minutes}
    }).select('id,status,created_at').single();
    if (error) return dbFail(error);
    const { error:auditError } = await db.from('audit_logs').insert({
      actor_id:g.s.userId,salon_id:g.s.salonId,action:'admin_approval.submit',entity:'admin_approval_request',
      entity_id:approval.id,meta:{action_type:'financial_policy',payload:approval ? {deposit_percent:values.deposit_percent,payment_hold_minutes:values.payment_hold_minutes}:{}}
    });
    if(auditError){console.error('[admin-settings] approval audit failed:',auditError.message);return fail(500,'audit_failed','The approval request could not be audited. Contact the owner.');}
    return ok({saved:true,pendingApproval:true,approvalId:approval.id});
  }

  const payload = Object.fromEntries(Object.entries(values).map(([k,v])=>[k,String(v)]));
  const { error } = await db.rpc('save_salon_settings', { p_actor:g.s.userId,p_salon:g.s.salonId,p_values:payload });
  if (error) return dbFail(error);
  return ok({ saved: true, pendingApproval: false });
}
