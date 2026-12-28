import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';
import { getSession } from '@/lib/session';

const schema=z.object({
  branchId:z.string().uuid().nullable().optional(),
  serviceId:z.string().uuid().nullable().optional(),
  name:z.string().trim().min(3).max(100),
  description:z.string().trim().max(500).optional(),
  discountType:z.enum(['percentage','fixed']),
  discountValue:z.number().positive().max(100000),
  maxDiscountAmount:z.number().int().positive().max(1000000).nullable().optional(),
  startsAt:z.string().datetime(),
  endsAt:z.string().datetime().nullable().optional()
});

export async function POST(req:Request){
  const g=await guard('policy:manage',{limit:10});
  if('res' in g)return g.res;
  if(g.s.role!=='admin')return fail(403,'admin_required','Only an administrator can configure discount rules.');
  const parsed=schema.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return fail(400,'invalid','Check the discount rule fields.');
  const b=parsed.data;
  if(b.discountType==='percentage'&&b.discountValue>100)return fail(400,'invalid_discount','Percentage discounts cannot exceed 100%.');
  if(b.endsAt&&new Date(b.endsAt)<=new Date(b.startsAt))return fail(400,'invalid_dates','The end date must be after the start date.');
  if(b.branchId&&!g.s.branchIds.includes(b.branchId))return fail(403,'branch_forbidden','The selected branch is outside your salon.');
  const db=admin();
  if(b.serviceId){
    const {data:service,error}=await db.from('salon_services').select('id,branch_id').eq('id',b.serviceId).eq('salon_id',g.s.salonId).maybeSingle();
    if(error)return dbFail(error);
    if(!service||(service.branch_id&&b.branchId&&service.branch_id!==b.branchId))return fail(400,'invalid_service','The service is not available in the selected rule scope.');
  }
  const {data:rule,error}=await db.from('discount_rules').insert({
    salon_id:g.s.salonId,branch_id:b.branchId??null,service_id:b.serviceId??null,
    name:b.name,description:b.description??null,discount_type:b.discountType,
    discount_value:b.discountValue,max_discount_amount:b.maxDiscountAmount??null,
    starts_at:b.startsAt,ends_at:b.endsAt??null,created_by:g.s.userId
  }).select('id').single();
  if(error)return dbFail(error);
  const {error:auditError}=await db.from('audit_logs').insert({
    actor_id:g.s.userId,salon_id:g.s.salonId,action:'discount.rule.created',entity:'discount_rule',entity_id:rule.id,
    meta:{branch_id:b.branchId??null,service_id:b.serviceId??null,discount_type:b.discountType,discount_value:b.discountValue,max_discount_amount:b.maxDiscountAmount??null}
  });
  if(auditError)return fail(500,'audit_failed','The discount rule was created but its audit record failed. Contact an administrator before applying it.');
  return ok({id:rule.id},201);
}

export async function GET(){
  const s=await getSession();
  if(!s)return fail(401,'unauthorized','Please sign in.');
  if(!['manager','admin'].includes(s.role))return fail(403,'forbidden','Only managers and administrators can view discount rules.');
  let q=admin().from('discount_rules')
    .select('id,name,description,branch_id,service_id,discount_type,discount_value,max_discount_amount,starts_at,ends_at,active,created_at')
    .eq('salon_id',s.salonId);
  if(s.role==='manager')q=q.eq('active',true);
  const {data,error}=await q.order('created_at',{ascending:false}).limit(200);
  if(error)return dbFail(error);
  return ok((data??[]).filter((r:any)=>!r.branch_id||s.branchIds.includes(r.branch_id)));
}

export async function PATCH(req:Request){
  const g=await guard('policy:manage',{limit:10});
  if('res' in g)return g.res;
  if(g.s.role!=='admin')return fail(403,'admin_required','Only an administrator can change discount rule status.');
  const parsed=z.object({ruleId:z.string().uuid(),active:z.boolean()}).safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return fail(400,'invalid','Provide a valid discount rule and status.');
  const db=admin();
  const {data:rule,error:loadError}=await db.from('discount_rules').select('id,branch_id,active').eq('id',parsed.data.ruleId).eq('salon_id',g.s.salonId).maybeSingle();
  if(loadError)return dbFail(loadError);if(!rule)return fail(404,'not_found','Discount rule not found.');
  const {data:updated,error}=await db.from('discount_rules').update({active:parsed.data.active}).eq('id',rule.id).eq('salon_id',g.s.salonId).select('id').maybeSingle();
  if(error)return dbFail(error);if(!updated)return fail(409,'concurrent_update','The rule changed before it could be updated.');
  const {error:auditError}=await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:parsed.data.active?'discount.rule.activated':'discount.rule.deactivated',entity:'discount_rule',entity_id:rule.id,meta:{branch_id:rule.branch_id,previous_active:rule.active,active:parsed.data.active}});
  if(auditError)return fail(500,'audit_failed','The rule status changed but the audit record failed.');
  return ok({id:rule.id,active:parsed.data.active});
}
