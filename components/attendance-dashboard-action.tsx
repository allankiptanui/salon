'use client';

import Link from 'next/link';

type AttendanceDashboardActionProps = {
  role: 'staff' | 'receptionist' | 'manager';
};

const copy = {
  staff: {
    eyebrow: 'Your shift',
    title: 'Ready to start your day?',
    description: 'Clock in, start or end a break, and keep track of your shift from one place.',
    action: 'Open attendance',
  },
  receptionist: {
    eyebrow: 'Your attendance',
    title: 'Manage your shift',
    description: 'Record your own attendance or open workforce tools to support your branch team.',
    action: 'Open attendance',
  },
  manager: {
    eyebrow: 'Workforce',
    title: 'Attendance and shift control',
    description: 'Open your attendance controls and review branch workforce activity, breaks and overtime.',
    action: 'Open workforce',
  },
} satisfies Record<AttendanceDashboardActionProps['role'], {
  eyebrow: string; title: string; description: string; action: string;
}>;

export function AttendanceDashboardAction({ role }: AttendanceDashboardActionProps) {
  const content = copy[role];

  return (
    <section className="group relative mt-5 overflow-hidden rounded-2xl border border-brand/25 bg-gradient-to-br from-brand/10 via-panel to-panel p-4 shadow-sm transition hover:border-brand/50 sm:p-5">
      <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-12 h-40 w-40 rounded-full bg-brand/10 blur-2xl" />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-brand/20 bg-panel text-brand shadow-sm">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">{content.eyebrow}</p>
            <h2 className="mt-1 font-display text-xl font-semibold sm:text-2xl">{content.title}</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">{content.description}</p>
          </div>
        </div>
        <Link
          href={'/app/' + role + '/workforce'}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {content.action}
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  );
}
