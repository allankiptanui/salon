import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { IndependentNotificationPreferences } from '@/components/independent-notification-preferences';

export const metadata:Metadata={title:'Notification preferences'};
export const dynamic='force-dynamic';

export default async function IndependentNotificationPreferencesPage(){
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)redirect('/login?next=/app/notifications');
  const {data,error}=await db.rpc('get_my_independent_notification_preferences');
  if(error||!data)return <main className="mx-auto max-w-3xl px-4 py-10"><h1 className="text-3xl font-semibold">Notification preferences</h1><p role="alert" className="card mt-5 text-sm text-danger">Preferences could not be loaded. Refresh and try again.</p></main>;
  return <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
    <p className="eyebrow">Account settings</p><h1 className="mt-2 text-3xl font-semibold">Notification preferences</h1>
    <p className="mt-2 text-sm text-muted">Manage transactional messages for your independent marketplace bookings.</p>
    <div className="mt-6"><IndependentNotificationPreferences initial={data as any}/></div>
    <Link href="/app/customer/independent-bookings" className="btn-ghost mt-5 inline-flex">Back to my bookings</Link>
  </main>;
}
