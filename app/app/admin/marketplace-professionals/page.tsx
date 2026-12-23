import type { Metadata } from 'next';
import { requirePlatformCapability } from '@/lib/platform-capabilities';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { IndependentProfessionalModeration } from '@/components/independent-professional-moderation';

export const metadata:Metadata={title:'Independent professional moderation'};
export const dynamic='force-dynamic';

export default async function IndependentProfessionalModerationPage(){
  await requirePlatformCapability('marketplace_moderator');
  const db=await createClient();
  const {data,error}=await db.from('professional_moderation_queue')
    .select('entity_type,entity_id,provider_account_id,professional_profile_id,subject,status,submitted_at,review_note')
    .order('submitted_at',{ascending:true});
  const profileIds=[...new Set((data??[]).filter((item:any)=>item.entity_type==='professional_profile').map((item:any)=>item.professional_profile_id))];
  const applicationByProfile=new Map<string,any>();
  if(profileIds.length){
    const {data:applications,error:applicationError}=await admin().from('professional_applications')
      .select('id,professional_profile_id,application_status,reviewer_note,submitted_at')
      .in('professional_profile_id',profileIds);
    if(applicationError) console.error('[professional-moderation] application context unavailable:',applicationError.code);
    for(const application of applications??[]) applicationByProfile.set(application.professional_profile_id,application);
  }
  const queue=(data??[]).map((item:any)=>({
    ...item,
    application_id:applicationByProfile.get(item.professional_profile_id)?.id??null,
    application_status:applicationByProfile.get(item.professional_profile_id)?.application_status??null,
    application_reviewer_note:applicationByProfile.get(item.professional_profile_id)?.reviewer_note??null
  }));
  return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
    <PageHeader title="Independent professional moderation" description="Review professional profiles, portfolio submissions and private verification requests before approving marketplace publication."/>
    {error&&<p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">The moderation queue is unavailable. Confirm that this account has Marketplace moderator capability and refresh.</p>}
    <IndependentProfessionalModeration initial={queue as any[]}/>
  </main>;
}
