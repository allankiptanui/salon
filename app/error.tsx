'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ErrorScene } from '@/components/error-scene';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [offline, setOffline] = useState(false);
  useEffect(() => setOffline(!navigator.onLine), []);
  return (
    <ErrorScene kind={offline ? 'offline' : 'broken'} code={error.digest}>
      <button type="button" onClick={reset}>Try again</button>
      <Link href="/">Go home</Link>
    </ErrorScene>
  );
}
