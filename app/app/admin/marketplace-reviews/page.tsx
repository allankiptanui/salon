import { requireRole } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { PageHeader } from '@/components/ui/page-header';
import { IndependentReviewModeration } from '@/components/independent-review-moderation';

export const dynamic='force-dynamic';

export default async function MarketplaceReviewModerationPage(){
 await requireRole(['admin']);
 const db=await createClient();
 const {data,error}=await db.rpc('get_independent_review_moderation_queue',{p_limit:100});
 return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
  <PageHeader title="Marketplace review moderation" description="Review customer feedback tied to completed independent bookings before it becomes public."/>
  {error&&<p role="alert" className="mb-4 rounded-xl bg-danger/5 p-3 text-sm text-danger">The moderation queue could not be loaded. Confirm that the administrator account has platform-level access.</p>}
  <IndependentReviewModeration initial={(data??[]) as any[]}/>
 </main>;
}
