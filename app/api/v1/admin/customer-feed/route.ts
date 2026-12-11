import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';

const schema=z.object({
 branchId:z.string().uuid().nullable().optional(),
 title:z.string().trim().min(3).max(100),
 body:z.string().trim().min(8).max(1000),
 category:z.enum(['tip','offer','announcement','recommendation','loyalty','aftercare']),
 startsAt:z.string().datetime({offset:true}).optional(),
 endsAt:z.string().datetime({offset:true}).nullable().optional()
});

export async function POST(req:Request){
 const g=await guard('policy:manage',{limit:20});if('res' in g)return g.res;
 const b=schema.safeParse(await req.json().catch(()=>null));if(!b.success)return fail(400,'invalid','Check the feed item fields.');
 if(b.data.branchId&&!g.s.branchIds.includes(b.data.branchId))return fail(403,'branch_forbidden','You cannot publish to this branch.');
 if(b.data.endsAt&&b.data.startsAt&&new Date(b.data.endsAt)<=new Date(b.data.startsAt))return fail(400,'invalid','Expiry must be after publication.');
 const db=admin();
 const {data:item,error}=await db.from('customer_feed_items').insert({
  salon_id:g.s.salonId,branch_id:b.data.branchId??null,title:b.data.title,body:b.data.body,
  category:b.data.category,starts_at:b.data.startsAt??new Date().toISOString(),ends_at:b.data.endsAt??null,created_by:g.s.userId
 }).select('id').single();
 if(error)return dbFail(error);
 if(b.data.category==='announcement'){
  let q=db.from('salon_customers').select('customer_id').eq('salon_id',g.s.salonId).eq('active',true);
  const {data:customers}=await q.limit(5000);
  if(customers?.length){const {error:nError}=await db.from('notifications').insert(customers.map((x:any)=>({user_id:x.customer_id,salon_id:g.s.salonId,title:'New salon announcement',body:b.data.title})));if(nError)console.error('[customer-feed] notification error:',nError.message);}
 }
 await db.from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:'customer_feed.created',entity:'customer_feed_item',entity_id:item.id,meta:{category:b.data.category,branch_id:b.data.branchId??null}});
 return ok({id:item.id});
}

export async function PATCH(req:Request){
 const g=await guard('policy:manage',{limit:20});if('res' in g)return g.res;
 const b=z.object({id:z.string().uuid(),active:z.boolean()}).safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Invalid feed item.');
 const {data,error}=await admin().from('customer_feed_items').update({active:b.data.active}).eq('id',b.data.id).eq('salon_id',g.s.salonId).select('id');
 if(error)return dbFail(error);if(!data?.length)return fail(404,'not_found','Feed item not found.');
 await admin().from('audit_logs').insert({actor_id:g.s.userId,salon_id:g.s.salonId,action:b.data.active?'customer_feed.activated':'customer_feed.deactivated',entity:'customer_feed_item',entity_id:b.data.id});
 return ok({id:b.data.id,active:b.data.active});
}
