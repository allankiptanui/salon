import Link from 'next/link';
import type { Role } from '@/lib/permissions';

const labels: Record<Role, string> = {
  customer: 'My requests',
  staff: 'My requests',
  receptionist: 'Requests awaiting reception',
  manager: 'Branch requests & approvals',
  admin: 'Assigned requests & escalations'
};

export function RequestsDashboardAction({ role, count }: { role: Role; count: number }) {
  if (count < 1) return null;
  return (
    <section className="mt-5">
      <Link href={`/app/${role}/requests`} className="card group flex flex-wrap items-center justify-between gap-3 border-brand/30 transition hover:border-brand/60 hover:shadow-sm">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z" />
              <path d="M8 9h8M8 13h8M8 17h4" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="font-semibold">{labels[role]}</p>
            <p className="mt-0.5 text-sm text-muted">{count} {count === 1 ? 'request needs' : 'requests need'} your attention</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full bg-brand px-3 py-1.5 text-sm font-semibold text-white">
          {count > 99 ? '99+' : count} <span aria-hidden="true">→</span>
        </span>
      </Link>
    </section>
  );
}
