import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';

export async function GET() {
 const g=await guard('settings:manage',{limit:30});if('res' in g)return g.res;
 if(g.s.role!=='admin')return fail(403,'forbidden','Only administrators can view expense approval limits.');
 const {data,error}=await admin().from('cash_expense_limits')
  .select('id,branch_id,category,limit_amount,active,updated_at')
  .eq('salon_id',g.s.salonId).order('branch_id').order('category');
 if(error)return dbFail(error);
 return ok(data??[]);
}
export async function POST(req:Request) {
 const g=await guard('settings:manage',{limit:20});if('res' in g)return g.res;
 if(g.s.role!=='admin')return fail(403,'forbidden','Only administrators can configure expense approval limits.');
 const body=z.object({branchId:z.string().uuid(),category:z.string().trim().min(2).max(80),limitAmount:z.number().int().min(0).max(10000000),active:z.boolean().default(true)}).safeParse(await req.json().catch(()=>null));
 if(!body.success)return fail(400,'invalid','Enter a valid branch, expense category and KES limit.');
 const db=admin();
 const {data:branch,error:branchError}=await db.from('salon_branches').select('id').eq('id',body.data.branchId).eq('salon_id',g.s.salonId).eq('active',true).maybeSingle();
 if(branchError)return dbFail(branchError);if(!branch)return fail(404,'branch_not_found','Branch not found.');
 const {data,error}=await db.from('cash_expense_limits').upsert({
  salon_id:g.s.salonId,branch_id:body.data.branchId,category:body.data.category,limit_amount:body.data.limitAmount,
  active:body.data.active,updated_by:g.s.userId,updated_at:new Date().toISOString()
 },{onConflict:'salon_id,branch_id,category'}).select('id').single();
 if(error)return dbFail(error);
 await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'cash.expense_limit.updated',
  entity:'cash_expense_limit',entity_id:data.id,meta:{branch_id:body.data.branchId,category:body.data.category,limit_amount:body.data.limitAmount,active:body.data.active}});
 return ok({id:data.id},201);
}
