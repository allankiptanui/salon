import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { homeFor } from '@/lib/permissions';

// /app sends each person to their own area.
export default async function AppIndex() {
  const s = await getSession();
  if (!s) redirect('/login');
  redirect(homeFor(s.role));
}
