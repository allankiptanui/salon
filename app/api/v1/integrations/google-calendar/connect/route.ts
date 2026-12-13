import { createHmac, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';

export const runtime='nodejs';
export async function GET(){
 const s=await getSession();
 if(!s||!['customer','staff'].includes(s.role))return NextResponse.redirect(new URL('/login',process.env.NEXT_PUBLIC_SITE_URL??'http://localhost:3000'));
 const clientId=process.env.GOOGLE_CALENDAR_CLIENT_ID;
 const secret=process.env.GOOGLE_CALENDAR_STATE_SECRET;
 if(!clientId||!secret)return NextResponse.json({error:'Google Calendar OAuth is not configured.'},{status:503});
 const state=randomBytes(24).toString('hex');
 const signature=createHmac('sha256',secret).update(state+':'+s.userId+':'+s.salonId).digest('hex');
 const redirectUri=process.env.GOOGLE_CALENDAR_REDIRECT_URI??((process.env.NEXT_PUBLIC_SITE_URL??'http://localhost:3000')+'/api/v1/integrations/google-calendar/callback');
 const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
 url.searchParams.set('client_id',clientId);url.searchParams.set('redirect_uri',redirectUri);
 url.searchParams.set('response_type','code');url.searchParams.set('scope','https://www.googleapis.com/auth/calendar.events');
 url.searchParams.set('access_type','offline');url.searchParams.set('prompt','consent');url.searchParams.set('include_granted_scopes','true');url.searchParams.set('state',state);
 const response=NextResponse.redirect(url);
 response.cookies.set('google_calendar_oauth_state',state+'.'+signature,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:600});
 return response;
}
