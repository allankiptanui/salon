import { notFound } from 'next/navigation';
import { IndependentProfessionalModeration } from '@/components/independent-professional-moderation';
import { IndependentProviderSetup } from '@/components/independent-provider-setup';

export const dynamic = 'force-dynamic';

const profileId = '00000000-0000-4000-8000-000000000101';
const applicationId = '00000000-0000-4000-8000-000000000102';
const providerAccountId = '00000000-0000-4000-8000-000000000103';

export default async function ProfessionalApplicationMockPage({
  searchParams
}: {
  searchParams: Promise<{ state?: string }>
}) {
  if (process.env.NODE_ENV === 'production' || process.env.E2E_MOCKS_ENABLED !== 'true') notFound();
  const { state } = await searchParams;
  const finalRejected = state === 'rejected';
  const approved = state === 'approved';

  return (
    <main className="mx-auto max-w-5xl space-y-12 px-4 py-10">
      <section aria-label="Administrator review acceptance fixture">
        <h1 className="mb-4 text-2xl font-semibold">Independent professional moderation</h1>
        <IndependentProfessionalModeration initial={[{
          entity_type: 'professional_profile',
          entity_id: profileId,
          provider_account_id: providerAccountId,
          professional_profile_id: profileId,
          subject: 'Amina Wanjiku — Natural hair specialist',
          status: 'pending_review',
          submitted_at: '2026-12-19T09:00:00.000Z',
          review_note: null,
          application_id: applicationId,
          application_status: 'submitted',
          application_reviewer_note: null
        }]} />
      </section>
      <section aria-label="Professional application feedback acceptance fixture">
        <h1 className="mb-4 text-2xl font-semibold">Professional application feedback</h1>
        <IndependentProviderSetup
          accountId={providerAccountId}
          accountName="Amina Independent"
          initialDeliveryMode="studio"
          profile={{
            id: profileId,
            display_name: 'Amina Wanjiku',
            headline: 'Natural hair specialist',
            bio: 'Protective styling and natural hair care.',
            years_experience: 6,
            publication_status: approved ? 'published' : 'rejected',
            rejection_reason: finalRejected ? 'Final decision: application rejected.' : approved ? null : 'Please clarify your studio location.'
          }}
          services={[{
            id: '00000000-0000-4000-8000-000000000104',
            name: 'Protective styling',
            category: 'Hair',
            duration_minutes: 120,
            price_minor: 350000,
            publication_status: 'draft'
          }]}
          applicationProgress={{
            id: applicationId,
            application_status: finalRejected ? 'rejected' : approved ? 'approved' : 'changes_requested',
            reviewer_note: finalRejected ? 'Final decision: application rejected.' : approved ? null : 'Please clarify your studio location and update the service area details.',
            current_section: 'locations',
            sections: [
              { section_key: 'professional_profile', section_status: 'completed', completed_at: '2026-12-19T09:00:00.000Z' },
              { section_key: 'services', section_status: 'completed', completed_at: '2026-12-19T09:00:00.000Z' },
              { section_key: 'locations', section_status: 'needs_attention', completed_at: null }
            ]
          }}
        />
      </section>
    </main>
  );
}
