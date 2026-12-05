import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { ProfileForm, PasswordForm } from '@/components/profile-forms';

export const dynamic = 'force-dynamic';

export default async function Profile() {
  const s = await requireRole(['customer', 'staff', 'manager', 'admin']);
  const { data } = await admin().from('profiles').select('full_name,phone,email').eq('id', s.userId).single();
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Profile</h1>
      <div className="grid max-w-xl gap-6">
        <ProfileForm fullName={data?.full_name ?? ''} phone={data?.phone ?? ''} email={data?.email ?? ''} />
        <PasswordForm />
      </div>
    </>
  );
}
