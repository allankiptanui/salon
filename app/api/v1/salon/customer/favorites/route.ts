import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const bodySchema=z.object({staffId:z.string().uuid()});

export async function POST(req:Request){
  const g=await authed(); if('res' in g) return g.res;
  if(g.s.role!=='customer') return fail(403,'forbidden','Only customers can save favourite stylists.');
  const b=bodySchema.safeParse(await req.json().catch(()=>null));
  if(!b.success) return fail(400,'invalid','Choose a valid stylist.');
  const db=admin();
  const {data:staff,error:staffError}=await db.from('staff_profiles').select('user_id').eq('salon_id',g.s.salonId).eq('user_id',b.data.staffId).eq('active',true).maybeSingle();
  if(staffError) return dbFail(staffError);
  if(!staff) return fail(404,'not_found','This stylist is not currently available.');
  const {error}=await db.from('customer_favorite_stylists').upsert({salon_id:g.s.salonId,customer_id:g.s.userId,staff_id:b.data.staffId},{onConflict:'salon_id,customer_id,staff_id'});
  if(error) return dbFail(error);
  return ok({staffId:b.data.staffId,favourite:true});
}

export async function DELETE(req:Request){
  const g=await authed(); if('res' in g) return g.res;
  if(g.s.role!=='customer') return fail(403,'forbidden','Only customers can manage favourite stylists.');
  const b=bodySchema.safeParse(await req.json().catch(()=>null));
  if(!b.success) return fail(400,'invalid','Choose a valid stylist.');
  const {error}=await admin().from('customer_favorite_stylists').delete().eq('salon_id',g.s.salonId).eq('customer_id',g.s.userId).eq('staff_id',b.data.staffId);
  if(error) return dbFail(error);
  return ok({staffId:b.data.staffId,favourite:false});
}
