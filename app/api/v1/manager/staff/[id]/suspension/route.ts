import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';

export async function PATCH(req:Request,ctx:{params:Promise<{id:string}>}){
 const g=await guard('staff:manage',{limit:20});
 if('res' in g)return g.res;
 if(g.s.role!=='manager')return fail(403,'forbidden','This action is reserved for branch managers.');
 const {id}=await ctx.params;
 if(!z.string().uuid().safeParse(id).success)return fail(400,'invalid','Invalid staff account.');
 const parsed=z.object({active:z.boolean(),reason:z.string().trim().min(5).max(1000)}).safeParse(await req.json().catch(()=>null));
 if(!parsed.success)return fail(400,'invalid_reason','Enter a reason of at least five characters.');
 const {error}=await admin().rpc('set_manager_staff_active',{
  p_actor:g.s.userId,p_salon:g.s.salonId,p_staff:id,p_active:parsed.data.active,p_reason:parsed.data.reason
 });
 if(error)return dbFail(error);
 return ok({id,active:parsed.data.active});
}
