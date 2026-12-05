import type { Metadata } from 'next';

// Signed-in screens must never appear in search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AreaRoot({ children }: { children: React.ReactNode }) {
  return children;
}
