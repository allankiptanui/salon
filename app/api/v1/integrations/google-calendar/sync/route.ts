import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed } from '@/lib/api';
import { syncAppointmentToGoogle } from '@/lib/google-calendar';

export const runtime='nodejs';
export async function POST(req:Request){
 const g=await authed();if('res' in g)return g.res;
 if(!['customer','staff'].includes(g.s.role))return fail(403,'forbidden','Only customers and staff can sync their own calendar events.');
 const b=z.object({appointmentId:z.string().uuid()}).safeParse(await req.json().catch(()=>null));
 if(!b.success)return fail(400,'invalid','Invalid appointment.');
 try{
  const result=await syncAppointmentToGoogle(g.s.salonId,g.s.userId,b.data.appointmentId,'upsert');
  return ok(result);
 }catch(error){
  console.error('[google-calendar] manual sync failed:',error);
  return fail(502,'calendar_sync_failed','Google Calendar could not be updated. Reconnect your calendar or try again later.');
 }
}
