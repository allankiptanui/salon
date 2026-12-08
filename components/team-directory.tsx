'use client';

import Image from 'next/image';
import { useMemo, useState } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { StaffEditor } from '@/components/staff-editor';
import { StaffAccessAction } from '@/components/staff-access-action';

type Service = { id: string; name: string; duration_min: number };
type Member = {
  id: string;
  name: string;
  email: string | null;
  photoUrl: string | null;
  active: boolean;
  membershipActive: boolean;
  bio: string;
  selectedServices: string[];
  services: Service[];
  hours: { weekday: number; start: string; end: string }[];
  history: { id: string; serviceName: string; changeType: string; reason: string; changedBy: string; createdAt: string }[];
};

const PAGE_SIZE = 24;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function initials(name: string) {
  return name.trim().split(/\\s+/).slice(0, 2).map(part => part[0] ?? '').join('').toUpperCase() || '?';
}

export function TeamDirectory({ members, allServices, canManageAccess }: {
  members: Member[];
  allServices: { id: string; name: string }[];
  canManageAccess: boolean;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return members.filter(member => !q || member.name.toLocaleLowerCase().includes(q) || (member.email ?? '').toLocaleLowerCase().includes(q));
  }, [members, query]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const selected = members.find(member => member.id === selectedId) ?? null;

  function updateQuery(value: string) {
    setQuery(value);
    setPage(1);
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold">Branch team</h2>
          <p className="mt-1 text-sm text-muted">Select a team member to view their profile and manage their work settings.</p>
        </div>
        <label className="w-full sm:max-w-xs">
          <span className="sr-only">Search team members</span>
          <input className="field" type="search" value={query} onChange={event => updateQuery(event.target.value)} placeholder="Find a team member…" />
        </label>
      </div>
      <div className="flex items-center justify-between text-xs text-muted">
        <span>{filtered.length} {filtered.length === 1 ? 'team member' : 'team members'}</span>
        {query && <button type="button" className="underline" onClick={() => updateQuery('')}>Clear search</button>}
      </div>
      {!filtered.length ? (
        <p className="card text-sm text-muted">{query ? 'No team members match that search.' : 'No stylists are assigned to this branch.'}</p>
      ) : (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
          {visible.map(member => (
            <button key={member.id} type="button" onClick={() => setSelectedId(member.id)}
              className="group flex min-w-0 flex-col items-center gap-2 rounded-2xl border border-transparent p-3 text-center transition hover:border-line hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              aria-label={`Open ${member.name}'s team profile`}>
              <span className="relative block h-16 w-16 overflow-hidden rounded-full bg-brand/10 ring-1 ring-fg/10 transition group-hover:ring-2 group-hover:ring-brand sm:h-20 sm:w-20">
                {member.photoUrl
                  ? <Image src={member.photoUrl} alt="" fill sizes="80px" unoptimized className="object-cover" />
                  : <span className="flex h-full w-full items-center justify-center text-lg font-semibold text-brand">{initials(member.name)}</span>}
              </span>
              <span className="w-full truncate text-sm font-medium">{member.name}</span>
            </button>
          ))}
        </div>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-between border-t border-line pt-3 text-sm">
          <button type="button" className="btn-ghost" disabled={page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}>Previous</button>
          <span className="text-xs text-muted">Page {page} of {pages}</span>
          <button type="button" className="btn-ghost" disabled={page >= pages} onClick={() => setPage(value => Math.min(pages, value + 1))}>Next</button>
        </div>
      )}

      <Dialog open={!!selected} onClose={() => setSelectedId(null)} labelledBy="team-member-title" variant="full">
        {selected && (
          <div className="max-h-[94dvh] overflow-y-auto rounded-3xl border border-line bg-canvas p-4 shadow-lifted sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4 border-b border-line pb-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="relative block h-14 w-14 shrink-0 overflow-hidden rounded-full bg-brand/10">
                  {selected.photoUrl
                    ? <Image src={selected.photoUrl} alt="" fill sizes="56px" unoptimized className="object-cover" />
                    : <span className="flex h-full w-full items-center justify-center font-semibold text-brand">{initials(selected.name)}</span>}
                </span>
                <div className="min-w-0">
                  <h2 id="team-member-title" className="truncate font-display text-xl font-semibold">{selected.name}</h2>
                  <p className="truncate text-sm text-muted">{selected.email ?? 'No email on file'}</p>
                  <p className="mt-1 text-xs text-muted">{selected.membershipActive ? 'Salon access active' : 'Salon access suspended'} · {selected.active ? 'Available for bookings' : 'Not taking bookings'}</p>
                </div>
              </div>
              <button type="button" className="btn-ghost shrink-0" onClick={() => setSelectedId(null)} aria-label="Close team member details">Close</button>
            </div>

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
              <div className="space-y-4">
                {canManageAccess && <StaffAccessAction id={selected.id} name={selected.name} active={selected.membershipActive} />}
                <section className="card space-y-2">
                  <h3 className="font-semibold">Current service permissions</h3>
                  {selected.services.length
                    ? <div className="flex flex-wrap gap-2">{selected.services.map(service => <span key={service.id} className="rounded-full border border-fg/15 px-3 py-1.5 text-xs">{service.name} · {service.duration_min} min</span>)}</div>
                    : <p className="text-sm text-muted">No services assigned.</p>}
                </section>
                <section className="card">
                  <h3 className="font-semibold">Service assignment history</h3>
                  <p className="mb-3 mt-1 text-xs text-muted">{selected.history.length} recorded changes</p>
                  {!selected.history.length ? <p className="text-sm text-muted">No service changes recorded.</p> : (
                    <ul className="space-y-3">{selected.history.map(item => (
                      <li key={item.id} className="border-t border-line pt-3">
                        <p className="text-sm font-medium">{item.serviceName} · {item.changeType === 'assigned' ? 'Assigned' : 'Revoked'}</p>
                        <p className="mt-1 text-xs text-muted">{item.reason} · {item.changedBy} · {new Date(item.createdAt).toLocaleString('en-KE')}</p>
                      </li>
                    ))}</ul>
                  )}
                </section>
              </div>
              <div className="min-w-0">
                {selected.membershipActive ? (
                  <StaffEditor key={selected.id} id={selected.id} name={selected.name} email={selected.email}
                    active={selected.active} bio={selected.bio} photoUrl={selected.photoUrl}
                    services={allServices} selected={selected.selectedServices} hours={selected.hours} />
                ) : (
                  <section className="card">
                    <h3 className="font-semibold">Stylist settings unavailable</h3>
                    <p className="mt-1 text-sm text-muted">Restore this person’s salon access before editing their services, profile or working hours.</p>
                  </section>
                )}
              </div>
            </div>
          </div>
        )}
      </Dialog>
    </section>
  );
}
