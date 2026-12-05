'use client';
import { useRouter } from 'next/navigation';
export function MarkAllRead() {
  const router = useRouter();
  return (
    <button className="btn-ghost !min-h-9 !px-4" onClick={async () => {
      await fetch('/api/v1/notifications/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ all: true }) });
      router.refresh();
    }}>Mark all read</button>
  );
}
