import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { encryptCalendarToken } from '@/lib/google-calendar';

export const runtime='nodejs';
export async function GET(req:Request){
 const s=await getSession();
 const base=process.env.NEXT_PUBLIC_SITE_URL??'http://localhost:3000';
 const settingsPath=s?.role==='staff'?'/app/staff/calendar-settings':'/app/customer/calendar-settings';
 const fail=(reason:string)=>NextResponse.redirect(new URL(settingsPath+'?google='+encodeURIComponent(reason),base));
 if(!s||!['customer','staff'].includes(s.role))return fail('session_expired');
 const url=new URL(req.url);const code=url.searchParams.get('code');const state=url.searchParams.get('state');
 if(url.searchParams.get('error'))return fail('consent_cancelled');
 const cookie=(await cookies()).get('google_calendar_oauth_state')?.value;
 const [cookieState,cookieSig]=cookie?.split('.')??[];
 const secret=process.env.GOOGLE_CALENDAR_STATE_SECRET;
 if(!code||!state||!cookieState||!cookieSig||!secret||state!==cookieState)return fail('invalid_state');
 const expected=createHmac('sha256',secret).update(state+':'+s.userId+':'+s.salonId).digest();
 let actual:Buffer;try{actual=Buffer.from(cookieSig,'hex');}catch{return fail('invalid_state');}
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return fail('invalid_state');
 const redirectUri=process.env.GOOGLE_CALENDAR_REDIRECT_URI??(base+'/api/v1/integrations/google-calendar/callback');
 const tokenResponse=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({
  code,client_id:process.env.GOOGLE_CALENDAR_CLIENT_ID??'',client_secret:process.env.GOOGLE_CALENDAR_CLIENT_SECRET??'',redirect_uri:redirectUri,grant_type:'authorization_code'
 })});
 const token=await tokenResponse.json().catch(()=>({}));
 if(!tokenResponse.ok)return fail('token_exchange_failed');
 const db=admin();
 let encrypted=token.refresh_token?encryptCalendarToken(token.refresh_token):null;
 if(!encrypted){
  const {data:existing}=await db.from('google_calendar_connections').select('encrypted_refresh_token').eq('salon_id',s.salonId).eq('user_id',s.userId).maybeSingle();
  encrypted=existing?.encrypted_refresh_token??null;
 }
 if(!encrypted)return fail('refresh_token_missing_reconnect_with_consent');
 const {error}=await db.from('google_calendar_connections').upsert({
  salon_id:s.salonId,user_id:s.userId,encrypted_refresh_token:encrypted,calendar_id:'primary',
  granted_scopes:String(token.scope??'').split(' ').filter(Boolean),sync_enabled:true,updated_at:new Date().toISOString()
 },{onConflict:'salon_id,user_id'});
 if(error)return fail('connection_save_failed');
 const response=NextResponse.redirect(new URL(settingsPath+'?google=connected',base));
 response.cookies.delete('google_calendar_oauth_state');
 return response;
}
