import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const schema = z.object({
  branchId: z.string().uuid(),
  handoverTo: z.string().trim().max(100).optional().default(''),
  notes: z.string().trim().min(10).max(2000),
  openQueueCount: z.number().int().min(0).max(10000),
  pendingAppointmentCount: z.number().int().min(0).max(10000),
  cashVariance: z.number().finite().min(-10000000).max(10000000).default(0)
});

export async function GET(req: Request) {
  const g = await authed(30);
  if ('res' in g) return g.res;
  if (!['receptionist','manager','admin'].includes(g.s.role)) return fail(403,'forbidden','Reception handovers are limited to reception and management.');
  const branchId = new URL(req.url).searchParams.get('branch');
  if (!branchId || !g.s.branchIds.includes(branchId)) return fail(403,'branch_forbidden','Select a branch you are authorized to access.');
  const {data,error}=await admin().from('reception_shift_handovers')
    .select('id,created_by,handover_to,notes,open_queue_count,pending_appointment_count,cash_variance,created_at,acknowledged_by,acknowledged_at')
    .eq('salon_id',g.s.salonId).eq('branch_id',branchId).order('created_at',{ascending:false}).limit(15);
  if(error)return dbFail(error);
  return ok(data??[]);
}

export async function POST(req: Request) {
  const g = await authed(10);
  if ('res' in g) return g.res;
  if (!['receptionist','manager','admin'].includes(g.s.role)) return fail(403,'forbidden','Reception handovers are limited to reception and management.');
  const parsed=schema.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return fail(400,'invalid_handover','Enter handover notes and valid outstanding-work counts.');
  const input=parsed.data;
  if(!g.s.branchIds.includes(input.branchId))return fail(403,'branch_forbidden','You cannot record a handover for this branch.');
  const db=admin();
  const {data:branch,error:branchError}=await db.from('salon_branches').select('id')
    .eq('id',input.branchId).eq('salon_id',g.s.salonId).eq('active',true).maybeSingle();
  if(branchError)return dbFail(branchError);
  if(!branch)return fail(404,'branch_not_found','Branch not found.');
  const {data,error}=await db.from('reception_shift_handovers').insert({
    salon_id:g.s.salonId,branch_id:input.branchId,created_by:g.s.userId,
    handover_to:input.handoverTo||null,notes:input.notes,
    open_queue_count:input.openQueueCount,pending_appointment_count:input.pendingAppointmentCount,
    cash_variance:input.cashVariance
  }).select('id,created_by,handover_to,notes,open_queue_count,pending_appointment_count,cash_variance,created_at,acknowledged_by,acknowledged_at').single();
  if(error)return dbFail(error);
  const {error:auditError}=await db.from('audit_logs').insert({
    actor_id:g.s.userId,salon_id:g.s.salonId,action:'reception.shift_handover_recorded',
    entity:'reception_shift_handover',entity_id:data.id,
    meta:{branch_id:input.branchId,open_queue_count:input.openQueueCount,
      pending_appointment_count:input.pendingAppointmentCount,cash_variance:input.cashVariance}
  });
  if(auditError)console.error('[reception-handover] audit insert failed:',auditError.message);
  return ok(data,201);
}


const acknowledgeSchema = z.object({ id: z.string().uuid() });

export async function PATCH(req: Request) {
  const g = await authed(10);
  if ('res' in g) return g.res;
  if (!['receptionist','manager','admin'].includes(g.s.role)) return fail(403,'forbidden','Reception handovers are limited to reception and management.');
  const parsed=acknowledgeSchema.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return fail(400,'invalid_handover','Choose a valid handover to acknowledge.');
  const db=admin();
  const {data:handover,error:lookupError}=await db.from('reception_shift_handovers')
    .select('id,branch_id,created_by,acknowledged_at').eq('id',parsed.data.id).eq('salon_id',g.s.salonId).maybeSingle();
  if(lookupError)return dbFail(lookupError);
  if(!handover)return fail(404,'handover_not_found','Handover record not found.');
  if(!g.s.branchIds.includes(handover.branch_id))return fail(403,'branch_forbidden','You cannot acknowledge this branch handover.');
  if(handover.created_by===g.s.userId)return fail(409,'self_acknowledgement','A different team member must acknowledge the handover.');
  if(handover.acknowledged_at)return fail(409,'already_acknowledged','This handover has already been acknowledged.');
  const now=new Date().toISOString();
  const {data,error}=await db.from('reception_shift_handovers')
    .update({acknowledged_by:g.s.userId,acknowledged_at:now})
    .eq('id',handover.id).eq('salon_id',g.s.salonId).is('acknowledged_at',null)
    .select('id,acknowledged_by,acknowledged_at').maybeSingle();
  if(error)return dbFail(error);
  if(!data)return fail(409,'already_acknowledged','Another team member has already acknowledged this handover.');
  const {error:auditError}=await db.from('audit_logs').insert({
    actor_id:g.s.userId,salon_id:g.s.salonId,action:'reception.shift_handover_acknowledged',
    entity:'reception_shift_handover',entity_id:handover.id,meta:{branch_id:handover.branch_id,created_by:handover.created_by}
  });
  if(auditError)console.error('[reception-handover] acknowledgement audit insert failed:',auditError.message);
  return ok(data);
}
