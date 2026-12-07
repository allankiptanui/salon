import { requireRole } from '@/lib/session';
import { PageHeader } from '@/components/ui/page-header';
import { GoogleCalendarSettings } from '@/components/google-calendar-settings';
import { admin } from '@/lib/supabase/admin';

export const dynamic='force-dynamic';
export default async function CalendarSettings({searchParams}:{searchParams:Promise<{google?:string}>}){
 const s=await requireRole(['customer','staff']);
 const sp=await searchParams;
 let query=admin().from('appointments').select('id,starts_at,status,salon_services!appointments_service_id_fkey(name)').eq('salon_id',s.salonId).eq('status','confirmed').gte('starts_at',new Date().toISOString()).order('starts_at').limit(20);
 query=s.role==='customer'?query.eq('customer_id',s.userId):query.eq('staff_id',s.userId);
 const {data:appointments}=await query;
 const items=(appointments??[]).map((a:any)=>({id:a.id,starts_at:a.starts_at,status:a.status,service:a.salon_services?.name??'Salon appointment'}));
 return <><PageHeader title="Calendar settings" description={s.role==='customer'?'Connect your personal Google Calendar to keep confirmed salon bookings visible alongside your other plans.':'Connect your personal Google Calendar to keep your confirmed client appointments visible alongside your other plans.'}/><GoogleCalendarSettings notice={sp.google} appointments={items}/></>;
}
