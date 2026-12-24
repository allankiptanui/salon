import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'Subscription management · Lilland platform owner' };
export const dynamic = 'force-dynamic';

/**
 * Subscription catalogue writes are platform-owner-only. The former catalogue
 * editor route is retained as a compatibility redirect for bookmarked links.
 */
export default function SubscriptionCatalogAdminPage() {
  redirect('/platform-owner/subscriptions');
}
