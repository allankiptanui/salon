'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Server-rendered appointment views are force-dynamic. Polling makes changes
// from other users visible without requiring Realtime or a paid service.
export function RefreshAppointments() {
  const router = useRouter();

  useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), 60_000);
    return () => window.clearInterval(timer);
  }, [router]);

  return (
    <button type="button" className="btn-ghost btn-sm" onClick={() => router.refresh()}>
      Refresh
    </button>
  );
}
