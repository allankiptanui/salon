import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const schema=z.object({
  channel:z.enum(['email','sms','whatsapp']),
  transactionalOptIn:z.boolean(),
  marketingOptIn:z.boolean()
});

export async function GET(){
  const g=await authed();
  if('res' in g)return g.res;
  const {data,error}=await admin().from('notification_channel_preferences')
    .select('channel,transactional_opt_in,marketing_opt_in,opted_out_at,updated_at')
    .eq('salon_id',g.s.salonId).eq('user_id',g.s.userId);
  if(error)return dbFail(error);
  return ok(data??[]);
}

export async function PUT(req:Request){
  const g=await authed();
  if('res' in g)return g.res;
  const parsed=schema.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return fail(400,'invalid','Choose valid notification preferences.');
  const p=parsed.data;
  const {error}=await admin().from('notification_channel_preferences').upsert({
    salon_id:g.s.salonId,user_id:g.s.userId,channel:p.channel,
    transactional_opt_in:p.transactionalOptIn,marketing_opt_in:p.marketingOptIn,
    opted_out_at:p.transactionalOptIn||p.marketingOptIn?null:new Date().toISOString(),updated_at:new Date().toISOString()
  },{onConflict:'salon_id,user_id,channel'});
  if(error)return dbFail(error);
  await admin().from('audit_logs').insert({
    actor_id:g.s.userId,salon_id:g.s.salonId,action:'notification.preference.updated',
    entity:'notification_preference',entity_id:`${g.s.userId}:${p.channel}`,
    meta:{channel:p.channel,transactional_opt_in:p.transactionalOptIn,marketing_opt_in:p.marketingOptIn}
  });
  return ok({channel:p.channel,transactionalOptIn:p.transactionalOptIn,marketingOptIn:p.marketingOptIn});
}
