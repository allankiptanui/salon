import { admin } from '@/lib/supabase/admin';
import { authed } from '@/lib/api';

export async function GET(){
 const g=await authed();if('res' in g)return g.res;
 if(!['customer','staff'].includes(g.s.role))return Response.json({connected:false},{status:403});
 const {data}=await admin().from('google_calendar_connections').select('connected_at,sync_enabled,calendar_id').eq('salon_id',g.s.salonId).eq('user_id',g.s.userId).maybeSingle();
 return Response.json({connected:!!data,syncEnabled:!!data?.sync_enabled,connectedAt:data?.connected_at??null,calendarId:data?.calendar_id??null});
}
