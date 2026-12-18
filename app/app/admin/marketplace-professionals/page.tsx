import type { Metadata } from 'next';
import { requireRole } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { PageHeader } from '@/components/ui/page-header';
import { IndependentProfessionalModeration } from '@/components/independent-professional-moderation';

export const metadata:Metadata={title:'Independent professional moderation'};
export const dynamic='force-dynamic';

export default async function IndependentProfessionalModerationPage(){
  await requireRole(['admin']);
  const db=await createClient();
  const {data,error}=await db.from('professional_moderation_queue')
    .select('entity_type,entity_id,provider_account_id,professional_profile_id,subject,status,submitted_at,review_note')
    .order('submitted_at',{ascending:true});
  return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
    <PageHeader title="Independent professional moderation" description="Review professional profiles, portfolio submissions and private verification requests before approving marketplace publication."/>
    {error&&<p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">The moderation queue is unavailable. Confirm that this account has platform administrator access and refresh.</p>}
    <IndependentProfessionalModeration initial={(data??[]) as any[]}/>
  </main>;
}
