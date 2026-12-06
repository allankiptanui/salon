import { requireRole } from '@/lib/session';
import { PageHeader } from '@/components/ui/page-header';
import { GoogleCalendarSettings } from '@/components/google-calendar-settings';

export const dynamic='force-dynamic';
export default async function CalendarSettings({searchParams}:{searchParams:Promise<{google?:string}>}){
 await requireRole(['customer']);
 const sp=await searchParams;
 return <><PageHeader title="Calendar settings" description="Connect your personal Google Calendar to keep confirmed salon bookings visible alongside your other plans."/><GoogleCalendarSettings notice={sp.google}/></>;
}
