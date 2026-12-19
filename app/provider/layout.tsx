import Link from 'next/link';

const links = [
  { href: '/provider/bookings', label: 'Bookings' },
  { href: '/provider/calendar', label: 'Calendar' },
  { href: '/provider/setup', label: 'Professional profile' },
  { href: '/provider/settings', label: 'Locations & availability' },
  { href: '/provider/billing', label: 'Billing' }
];

export default function ProviderWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <>
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <Link href="/provider/bookings" className="font-semibold tracking-tight">Lilland <span className="font-normal text-muted">· Independent workspace</span></Link>
        <nav aria-label="Independent provider navigation" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {links.map(link => <Link key={link.href} href={link.href} className="text-muted transition-colors hover:text-ink">{link.label}</Link>)}
        </nav>
      </div>
    </header>
    {children}
  </>;
}
