import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { ProfileForm, PasswordForm } from '@/components/profile-forms';
import { PageHeader } from '@/components/ui/page-header';
import { AccessibilityPreferences } from '@/components/accessibility-preferences';

export const dynamic = 'force-dynamic';

export default async function Profile() {
  const s = await requireRole(['customer', 'staff', 'manager', 'admin']);
  const { data } = await admin().from('profiles').select('full_name,phone,email').eq('id', s.userId).single();
  return (
    <>
      <PageHeader title="Profile" />
      <div className="grid max-w-xl gap-6">
        <ProfileForm fullName={data?.full_name ?? ''} phone={data?.phone ?? ''} email={data?.email ?? ''} />
        <PasswordForm />
        <AccessibilityPreferences userId={s.userId} role={s.role} />
      </div>
    </>
  );
}
