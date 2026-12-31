import Link from 'next/link';
import { CalendarCheck, ShieldCheck, Sparkles } from 'lucide-react';
import { Logo } from '@/components/ui/logo';

// Split-screen on desktop (brand panel + form), single calm card on mobile.
export function AuthLayout({ title, subtitle, aside, children }: { title: string; subtitle?: string; aside?: { headline: string; items: [typeof Sparkles, string, string][] }; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.05fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-champagne p-12 lg:flex">
        <span aria-hidden className="absolute -right-24 -top-24 h-96 w-96 rounded-full border border-gold/40" />
        <span aria-hidden className="absolute -bottom-32 -left-20 h-96 w-96 rounded-full border border-gold/30" />
        <Link href="/" aria-label="Lilland Salon home" className="relative w-fit"><Logo /></Link>
        <div className="relative max-w-md">
          <h2 className="text-5xl font-semibold leading-tight">{aside?.headline ?? 'Your next appointment is a minute away.'}</h2>
          <ul className="mt-10 space-y-5 text-sm">
            {(aside?.items ?? [[CalendarCheck, 'Real availability', 'See the times each stylist has free and book instantly.'], [ShieldCheck, 'Your time is held', 'Nobody can take your slot once you have booked it.'], [Sparkles, 'Simple changes', 'Manage or cancel your appointments from your account.']]).map(([I, t, d]: any) => (
              <li key={t} className="flex gap-4"><span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-card/70 text-brand"><I size={18} /></span><div><p className="font-medium">{t}</p><p className="text-muted">{d}</p></div></li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-muted">© {new Date().getFullYear()} Lilland Salon</p>
      </aside>
      <main id="main" className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-md animate-rise">
          <Link href="/" aria-label="Lilland Salon home" className="mb-10 inline-block lg:hidden"><Logo /></Link>
          <h1 className="text-4xl font-semibold">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
