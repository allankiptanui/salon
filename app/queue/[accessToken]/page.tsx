import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicQueueStatus } from '@/components/public-queue-status';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your queue status', robots: { index: false, follow: false } };

export default async function QueueStatusPage({ params }: { params: Promise<{ accessToken: string }> }) {
  const { accessToken } = await params;
  if (!/^[a-f0-9]{64}$/i.test(accessToken)) notFound();
  return <PublicQueueStatus accessToken={accessToken} />;
}
