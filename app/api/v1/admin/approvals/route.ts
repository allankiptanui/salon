import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';

export async function GET() {
  const g=await guard('approval:manage',{limit:60});
  if('res' in g) return g.res;
  let q=admin().from('admin_approval_requests')
    .select('id,action_type,target_type,target_id,requested_by,decided_by,status,reason,payload,decision_note,created_at,decided_at')
    .eq('salon_id',g.s.salonId);
  if(g.s.authority!=='owner') q=q.eq('requested_by',g.s.userId);
  const {data,error}=await q.order('created_at',{ascending:false}).limit(200);
  if(error) return dbFail(error);
  const ids=[...new Set((data??[]).map((x:any)=>x.requested_by))];
  const {data:people,error:peopleError}=ids.length?await admin().from('profiles').select('id,full_name,email').in('id',ids):{data:[],error:null};
  if(peopleError) return dbFail(peopleError);
  const names=new Map((people??[]).map((p:any)=>[p.id,p.full_name||p.email]));
  return ok({approvals:(data??[]).map((x:any)=>({...x,requester_name:names.get(x.requested_by)||'Admin'}))});
}

export async function PATCH(req:Request) {
  const g=await guard('approval:manage',{limit:30});
  if('res' in g) return g.res;
  if(g.s.authority!=='owner') return fail(403,'authority_required','Only the salon owner can decide high-risk approval requests.');
  const parsed=z.object({id:z.string().uuid(),approve:z.boolean(),note:z.string().trim().max(1000).optional().default('')})
    .safeParse(await req.json().catch(()=>null));
  if(!parsed.success) return fail(400,'invalid_approval','Invalid approval decision.');
  const {error}=await admin().rpc('decide_admin_approval',{
    p_actor:g.s.userId,p_salon:g.s.salonId,p_request:parsed.data.id,
    p_approve:parsed.data.approve,p_note:parsed.data.note
  });
  if(error) return dbFail(error);
  return ok({id:parsed.data.id,status:parsed.data.approve?'approved':'rejected'});
}
