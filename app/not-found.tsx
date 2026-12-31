import Link from 'next/link';
import { ErrorScene } from '@/components/error-scene';

export default function NotFound() {
  return <ErrorScene kind="missing"><Link href="/">Go home</Link><Link href="/app">Open my account</Link></ErrorScene>;
}
