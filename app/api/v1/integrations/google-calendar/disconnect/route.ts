import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed } from '@/lib/api';

export async function POST(){
 const g=await authed();if('res' in g)return g.res;
 if(!['customer','staff'].includes(g.s.role))return fail(403,'forbidden','Only customers and staff can manage personal calendar connections.');
 const db=admin();
 const {error}=await db.from('google_calendar_connections').delete().eq('salon_id',g.s.salonId).eq('user_id',g.s.userId);
 if(error)return fail(500,'server_error','Could not disconnect Google Calendar.');
 await db.from('google_calendar_event_links').delete().eq('salon_id',g.s.salonId).eq('user_id',g.s.userId);
 return ok({connected:false});
}
