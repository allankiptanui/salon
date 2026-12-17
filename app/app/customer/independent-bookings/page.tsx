import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { IndependentCustomerBookings } from '@/components/independent-customer-bookings';

export const metadata:Metadata={title:'My independent bookings'};
export const dynamic='force-dynamic';

export default async function IndependentBookingsPage(){
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)redirect('/login?next=/app/customer/independent-bookings');
  const {data,error}=await db.rpc('get_my_independent_bookings',{p_status:null,p_from:null,p_to:null,p_limit:100,p_offset:0});
  if(error) return <main className="mx-auto max-w-4xl px-4 py-10"><h1 className="text-3xl font-semibold">My independent bookings</h1><p role="alert" className="card mt-5 text-sm text-danger">Your independent bookings could not be loaded. Sign in with your customer account and refresh.</p></main>;
  return <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6"><p className="eyebrow">Customer account</p><h1 className="mt-2 text-3xl font-semibold">My independent bookings</h1><p className="mt-2 mb-7 text-sm text-muted">Track booking status and cancel a pending or confirmed appointment directly from your account.</p><IndependentCustomerBookings initial={data??[]}/></main>;
}
