import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';

const createSchema=z.object({
  staffId:z.string().uuid(),
  sourceBranchId:z.string().uuid(),
  targetBranchId:z.string().uuid(),
  effectiveDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason:z.string().trim().min(8).max(1000)
});
const reviewSchema=z.object({
  requestId:z.string().uuid(),
  decision:z.enum(['approved','rejected']),
  note:z.string().trim().max(1000).default('')
});

export async function GET(){
  const g=await guard('request:submit',{limit:60});
  if('res' in g)return g.res;
  const db=admin();
  let q=db.from('staff_transfer_requests')
    .select('id,staff_id,source_branch_id,target_branch_id,requested_by,effective_date,reason,status,review_note,created_at,reviewed_at,staff_profiles!staff_transfer_requests_staff_id_fkey(profiles(full_name,email)),source:salon_branches!staff_transfer_requests_source_branch_id_fkey(name),target:salon_branches!staff_transfer_requests_target_branch_id_fkey(name)')
    .eq('salon_id',g.s.salonId);
  if(g.s.role==='manager')q=q.in('source_branch_id',g.s.branchIds).eq('requested_by',g.s.userId);
  else if(g.s.role!=='admin'&&g.s.role!=='owner')return fail(403,'forbidden','You cannot view staff transfer requests.');
  const {data,error}=await q.order('created_at',{ascending:false}).limit(200);
  if(error)return dbFail(error);
  return ok({requests:data??[]});
}

export async function POST(req:Request){
  const g=await guard('request:submit',{limit:20});
  if('res' in g)return g.res;
  if(g.s.role!=='manager')return fail(403,'forbidden','Only a branch manager can request a permanent staff transfer.');
  const parsed=createSchema.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return fail(400,'invalid_request','Provide a stylist, source and destination branch, effective date and reason.');
  if(!g.s.branchIds.includes(parsed.data.sourceBranchId))return fail(403,'branch_forbidden','You can only request transfers from an assigned branch.');
  const db=admin();
  const {data,error}=await db.rpc('request_staff_transfer_for_salon',{
    p_actor:g.s.userId,p_salon:g.s.salonId,p_staff:parsed.data.staffId,
    p_source_branch:parsed.data.sourceBranchId,p_target_branch:parsed.data.targetBranchId,
    p_effective_date:parsed.data.effectiveDate,p_reason:parsed.data.reason
  });
  if(error){
    const m=String(error.message??'');
    if(m.includes('staff_branch_mismatch'))return fail(409,'staff_branch_mismatch','The stylist is no longer assigned to the selected source branch.');
    if(m.includes('transfer_already_pending'))return fail(409,'transfer_pending','This stylist already has a pending transfer request.');
    if(m.includes('invalid_branch'))return fail(400,'invalid_branch','Choose active branches in this salon.');
    if(m.includes('invalid_effective_date'))return fail(400,'invalid_effective_date','The effective date must be today or later.');
    if(m.includes('forbidden'))return fail(403,'forbidden','You are not authorised to request this transfer.');
    return dbFail(error);
  }
  return ok({requestId:data},201);
}

export async function PATCH(req:Request){
  const g=await guard('request:manage',{limit:30});
  if('res' in g)return g.res;
  if(g.s.role!=='admin'&&g.s.role!=='owner')return fail(403,'forbidden','Only an admin can approve or reject permanent staff transfers.');
  const parsed=reviewSchema.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return fail(400,'invalid_request','Provide a valid transfer request and decision.');
  const {data,error}=await admin().rpc('review_staff_transfer_for_salon',{
    p_actor:g.s.userId,p_salon:g.s.salonId,p_request:parsed.data.requestId,
    p_decision:parsed.data.decision,p_note:parsed.data.note||null
  });
  if(error){
    const m=String(error.message??'');
    if(m.includes('effective_date_not_reached'))return fail(409,'effective_date_not_reached','This transfer cannot take effect before its approved effective date. Review it again on or after that date.');
    if(m.includes('open_shift'))return fail(409,'open_shift','The stylist has an open shift. The shift must be closed before transfer approval.');
    if(m.includes('future_appointments_conflict'))return fail(409,'future_appointments_conflict','Reassign or reschedule all active appointments on or after the effective date before approving.');
    if(m.includes('future_time_off_conflict'))return fail(409,'future_time_off_conflict','Resolve pending or approved time off that extends beyond the effective date before approving.');
    if(m.includes('invalid_transition'))return fail(409,'invalid_transition','This transfer request has already been reviewed.');
    if(m.includes('staff_branch_mismatch'))return fail(409,'staff_branch_mismatch','The stylist branch has changed since this request was submitted.');
    if(m.includes('forbidden'))return fail(403,'forbidden','Only an authorised admin can approve transfers.');
    return dbFail(error);
  }
  return ok({requestId:data,decision:parsed.data.decision});
}
