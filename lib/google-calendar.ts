import 'server-only';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';

function encryptionKey(){
  const raw=process.env.GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY;
  if(!raw) throw new Error('GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY is not configured');
  const key=Buffer.from(raw,'base64');
  if(key.length!==32) throw new Error('Google Calendar encryption key must decode to 32 bytes');
  return key;
}
export function encryptCalendarToken(token:string){
  const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',encryptionKey(),iv);
  const encrypted=Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);
  return [iv.toString('base64'),cipher.getAuthTag().toString('base64'),encrypted.toString('base64')].join('.');
}
function decryptCalendarToken(value:string){
  const [iv,tag,data]=value.split('.');
  if(!iv||!tag||!data)throw new Error('Stored Google Calendar token is invalid');
  const decipher=createDecipheriv('aes-256-gcm',encryptionKey(),Buffer.from(iv,'base64'));
  decipher.setAuthTag(Buffer.from(tag,'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data,'base64')),decipher.final()]).toString('utf8');
}
async function accessToken(refreshToken:string){
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({
    client_id:process.env.GOOGLE_CALENDAR_CLIENT_ID??'',
    client_secret:process.env.GOOGLE_CALENDAR_CLIENT_SECRET??'',
    refresh_token:refreshToken,
    grant_type:'refresh_token'
  })});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok||!payload.access_token)throw new Error('Google Calendar token refresh failed');
  return payload.access_token as string;
}

export async function syncAppointmentToGoogle(salonId:string,userId:string,appointmentId:string,action:'upsert'|'delete'){
  const db=admin();
  const [{data:connection},{data:appointment},{data:link}] = await Promise.all([
    db.from('google_calendar_connections').select('id,encrypted_refresh_token,calendar_id,sync_enabled').eq('salon_id',salonId).eq('user_id',userId).maybeSingle(),
    db.from('appointments').select('id,starts_at,ends_at,status,customer_id,staff_id,profiles!appointments_customer_id_fkey(full_name),salon_services!appointments_service_id_fkey(name),staff_profiles!appointments_staff_id_fkey(profiles(full_name)),salon_branches!appointments_branch_fk(name)').eq('salon_id',salonId).eq('id',appointmentId).or('customer_id.eq.'+userId+',staff_id.eq.'+userId).maybeSingle(),
    db.from('google_calendar_event_links').select('id,google_event_id').eq('salon_id',salonId).eq('user_id',userId).eq('appointment_id',appointmentId).maybeSingle()
  ]);
  if(!connection?.sync_enabled||!appointment)return {synced:false,reason:'not_connected_or_missing'};
  const token=await accessToken(decryptCalendarToken(connection.encrypted_refresh_token));
  const calendar=encodeURIComponent(connection.calendar_id||'primary');
  const headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'};
  const base='https://www.googleapis.com/calendar/v3/calendars/'+calendar+'/events';
  if(action==='delete'||appointment.status==='cancelled'){
    if(link?.google_event_id){
      const response=await fetch(base+'/'+encodeURIComponent(link.google_event_id),{method:'DELETE',headers});
      if(!response.ok&&response.status!==404&&response.status!==410)throw new Error('Google Calendar event deletion failed');
      await db.from('google_calendar_event_links').update({sync_status:'deleted',last_synced_at:new Date().toISOString(),last_error:null,updated_at:new Date().toISOString()}).eq('id',link.id);
    }
    return {synced:true,deleted:true};
  }
  if(!['confirmed','arrived','waiting','in_service'].includes(appointment.status))return {synced:false,reason:'appointment_not_confirmed'};
  const event={
    summary:(appointment.salon_services as any)?.name??'Salon appointment',
    description:'Salon appointment · '+(appointment.customer_id===userId?'Stylist: '+((appointment.staff_profiles as any)?.profiles?.full_name??'Assigned stylist'):'Customer: '+((appointment.profiles as any)?.full_name??'Customer'))+' · Branch: '+((appointment.salon_branches as any)?.name??'Salon branch')+' · Booking reference: '+appointment.id.slice(0,8).toUpperCase(),
    start:{dateTime:appointment.starts_at},
    end:{dateTime:appointment.ends_at},
    reminders:{useDefault:false,overrides:[{method:'popup',minutes:1440},{method:'popup',minutes:120}]}
  };
  const response=await fetch(link?.google_event_id?base+'/'+encodeURIComponent(link.google_event_id):base,{
    method:link?.google_event_id?'PUT':'POST',headers,body:JSON.stringify(event)
  });
  const payload=await response.json().catch(()=>({}));
  if(!response.ok||!payload.id)throw new Error('Google Calendar event sync failed');
  const values={salon_id:salonId,user_id:userId,appointment_id:appointmentId,google_event_id:payload.id,sync_status:'synced',last_synced_at:new Date().toISOString(),last_error:null,updated_at:new Date().toISOString()};
  const {error}=await db.from('google_calendar_event_links').upsert(values,{onConflict:'salon_id,user_id,appointment_id'});
  if(error)throw new Error('Google Calendar sync record could not be saved');
  return {synced:true,eventId:payload.id};
}
