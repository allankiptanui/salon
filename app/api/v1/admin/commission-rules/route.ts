import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';

const schema=z.object({
  branchId:z.string().uuid().nullable().optional(),
  serviceId:z.string().uuid().nullable().optional(),
  label:z.string().trim().min(3).max(100),
  calculation:z.enum(['percentage','fixed']),
  rate:z.number().min(0).max(100000),
  effectiveFrom:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  effectiveTo:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()
});

export async function POST(req:Request){
  const g=await guard('policy:manage',{limit:15}); if('res' in g) return g.res;
  const b=schema.safeParse(await req.json().catch(()=>null));
  if(!b.success) return fail(400,'invalid','Check the commission rule fields.');
  if(b.data.effectiveTo&&b.data.effectiveTo<b.data.effectiveFrom) return fail(400,'invalid','End date must be after start date.');
  if(b.data.calculation==='percentage'&&b.data.rate>100) return fail(400,'invalid','Percentage commission cannot exceed 100%.');
  const db=admin();
  if(b.data.branchId&&!g.s.branchIds.includes(b.data.branchId)) return fail(403,'branch_forbidden','You cannot configure a branch outside your access.');
  if(b.data.serviceId){
    const {data:service,error}=await db.from('salon_services').select('id,branch_id').eq('salon_id',g.s.salonId).eq('id',b.data.serviceId).maybeSingle();
    if(error) return dbFail(error);
    if(!service||(service.branch_id&&b.data.branchId&&service.branch_id!==b.data.branchId)) return fail(400,'invalid_service','The service does not belong to the selected scope.');
  }
  const {data:rule,error}=await db.from('staff_commission_rules').insert({
    salon_id:g.s.salonId,branch_id:b.data.branchId??null,service_id:b.data.serviceId??null,
    label:b.data.label,calculation:b.data.calculation,rate:b.data.rate,currency:'KES',
    effective_from:b.data.effectiveFrom,effective_to:b.data.effectiveTo??null,created_by:g.s.userId
  }).select('id').single();
  if(error) return dbFail(error);
  let staffQuery=db.from('staff_profiles').select('user_id').eq('salon_id',g.s.salonId).eq('active',true);
  if(b.data.branchId) staffQuery=staffQuery.eq('branch_id',b.data.branchId);
  const {data:staff}=await staffQuery;
  const recipients=(staff??[]).map((x:any)=>({user_id:x.user_id,salon_id:g.s.salonId,title:'Commission policy updated',body:`A new commission rule "${b.data.label}" is effective from ${b.data.effectiveFrom}. Review the workforce policy details with your manager.`}));
  if(recipients.length){const {error:noticeError}=await db.from('notifications').insert(recipients);if(noticeError)console.error('[commission-rule] notification error:',noticeError.message);}
  await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'commission.rule.created',entity:'commission_rule',entity_id:rule.id,meta:{label:b.data.label,branch_id:b.data.branchId??null,service_id:b.data.serviceId??null,calculation:b.data.calculation,rate:b.data.rate,effective_from:b.data.effectiveFrom}});
  return ok({id:rule.id});
}
