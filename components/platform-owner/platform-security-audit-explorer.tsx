'use client';

import { Fragment, useMemo, useState } from 'react';
import {
  Activity, ArrowDownUp, ChevronDown, Fingerprint, Search, ShieldCheck, Users, X
} from 'lucide-react';

export type PlatformSecurityAuditEvent = {
  id: string;
  actor_user_id: string;
  target_user_id: string | null;
  event_type: string;
  reason: string;
  metadata: unknown;
  created_at: string;
};

type SortOption = 'newest' | 'oldest';

function formatDate(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-KE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Nairobi'
  }).format(parsed);
}

function metadataText(metadata: unknown) {
  try {
    return JSON.stringify(metadata ?? {});
  } catch {
    return '';
  }
}

function eventLabel(value: string) {
  return value.replace(/[._]/g, ' ').replace(/\s+/g, ' ').trim();
}

function Metric({ label, value, detail, icon: Icon }: {
  label: string; value: number; detail: string; icon: typeof Activity;
}) {
  return (
    <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted">{label}</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{new Intl.NumberFormat('en-KE').format(value)}</p>
          <p className="mt-1 text-[11px] text-muted">{detail}</p>
        </div>
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#D8C49B]/25 text-[#77633D]">
          <Icon size={17} aria-hidden />
        </span>
      </div>
    </article>
  );
}

export function PlatformSecurityAuditExplorer({ events }: { events: PlatformSecurityAuditEvent[] }) {
  const [query, setQuery] = useState('');
  const [eventType, setEventType] = useState('all');
  const [sort, setSort] = useState<SortOption>('newest');
  const [expanded, setExpanded] = useState<string | null>(null);

  const types = useMemo(() => [...new Set(events.map(event => event.event_type))].sort(), [events]);
  const actorCount = useMemo(() => new Set(events.map(event => event.actor_user_id)).size, [events]);
  const targetCount = useMemo(() => new Set(events.map(event => event.target_user_id).filter((id): id is string => Boolean(id))).size, [events]);
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('en');
    const rows = events.filter(event => {
      const matchesType = eventType === 'all' || event.event_type === eventType;
      const searchable = [
        event.id,
        event.event_type,
        event.actor_user_id,
        event.target_user_id ?? '',
        event.reason,
        metadataText(event.metadata)
      ].join(' ').toLocaleLowerCase('en');
      return matchesType && (!term || searchable.includes(term));
    });
    return rows.sort((a, b) => {
      const difference = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      return sort === 'oldest' ? difference : -difference;
    });
  }, [events, query, eventType, sort]);

  function clearFilters() {
    setQuery('');
    setEventType('all');
    setSort('newest');
    setExpanded(null);
  }

  if (events.length === 0) {
    return (
      <section aria-label="Security audit history" className="space-y-4">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Metric label="Events returned" value={0} detail="Most recent owner query" icon={Activity} />
          <Metric label="Event types" value={0} detail="In returned records" icon={Fingerprint} />
          <Metric label="Actors" value={0} detail="Distinct identities" icon={Users} />
          <Metric label="Target accounts" value={0} detail="Distinct identities" icon={ShieldCheck} />
        </div>
        <div className="rounded-2xl border border-dashed border-line bg-card px-6 py-12 text-center">
          <ShieldCheck size={30} aria-hidden className="mx-auto text-muted" />
          <h2 className="mt-3 font-semibold">No platform security events recorded</h2>
          <p className="mx-auto mt-1 max-w-lg text-sm text-muted">The current owner-authorized audit query returned no recent capability or global-account events.</p>
        </div>
        <p className="text-xs leading-relaxed text-muted">This page reads the latest 100 platform security records from the append-only platform ledger. It is separate from Salon branch audit logs.</p>
      </section>
    );
  }

  return (
    <section aria-label="Security event explorer" className="space-y-5">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric label="Events returned" value={events.length} detail="Latest records from owner query" icon={Activity} />
        <Metric label="Event types" value={types.length} detail="Represented in this result" icon={Fingerprint} />
        <Metric label="Actors" value={actorCount} detail="Distinct actor identities" icon={Users} />
        <Metric label="Target accounts" value={targetCount} detail="Distinct non-null targets" icon={ShieldCheck} />
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-[#172B2A] px-4 py-3 text-white sm:px-5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#D8C49B]">Investigation workspace</p>
            <h2 className="mt-1 text-lg font-semibold">Search platform security events</h2>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-medium text-white/90">
            <ShieldCheck size={13} aria-hidden /> Read-only audit ledger
          </span>
        </div>
        <div className="grid gap-3 p-4 sm:p-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(12rem,0.8fr)_minmax(11rem,0.7fr)]">
          <label className="min-w-0 text-sm font-medium" htmlFor="security-audit-search">
            Search event records
            <span className="relative mt-1 block">
              <Search size={17} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input id="security-audit-search" className="field pl-10" type="search" value={query}
                onChange={event => { setQuery(event.target.value); setExpanded(null); }}
                placeholder="Event, actor, target, reason, metadata or ID" />
            </span>
          </label>
          <label className="text-sm font-medium" htmlFor="security-audit-type">
            Event type
            <select id="security-audit-type" className="field mt-1 w-full" value={eventType}
              onChange={event => { setEventType(event.target.value); setExpanded(null); }}>
              <option value="all">All event types</option>
              {types.map(type => <option value={type} key={type}>{eventLabel(type)}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium" htmlFor="security-audit-sort">
            <span className="inline-flex items-center gap-1.5">Sort by <ArrowDownUp size={13} aria-hidden className="text-muted" /></span>
            <select id="security-audit-sort" className="field mt-1 w-full" value={sort}
              onChange={event => setSort(event.target.value as SortOption)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 sm:px-5">
          <p className="text-sm font-medium" aria-live="polite">
            {filtered.length} matching events <span className="ml-1 font-normal text-muted">· {events.length} records loaded</span>
          </p>
          {(query || eventType !== 'all' || sort !== 'newest') && (
            <button type="button" className="action-link" onClick={clearFilters}><X size={14} aria-hidden /> Clear search and filters</button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-line bg-card px-6 py-10 text-center">
          <p className="font-semibold">No matching audit events</p>
          <p className="mt-1 text-sm text-muted">Try another term or clear one or more filters.</p>
          <button type="button" className="btn-ghost mt-4" onClick={clearFilters}>Clear filters</button>
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-2xl border border-line bg-card shadow-sm md:block">
            <div className="table-wrap rounded-none border-0">
              <table className="table-clean min-w-[1040px]">
                <caption className="sr-only">Recent platform-wide security events</caption>
                <thead><tr>
                  <th scope="col">Event</th><th scope="col">Actor</th><th scope="col">Target</th>
                  <th scope="col">Reason</th><th scope="col">When</th><th scope="col"><span className="sr-only">Event metadata</span></th>
                </tr></thead>
                <tbody>
                  {filtered.map(event => (
                    <Fragment key={event.id}>
                      <tr>
                        <td>
                          <span className="block font-medium capitalize">{eventLabel(event.event_type)}</span>
                          <span className="mt-1 block max-w-44 truncate text-[11px] text-muted">{event.id}</span>
                        </td>
                        <td className="max-w-36 break-all text-xs">{event.actor_user_id}</td>
                        <td className="max-w-36 break-all text-xs">{event.target_user_id ?? '—'}</td>
                        <td className="max-w-64 whitespace-normal text-sm">{event.reason}</td>
                        <td className="whitespace-nowrap text-xs text-muted">{formatDate(event.created_at)}</td>
                        <td>
                          <button type="button" className="action-link" aria-expanded={expanded === event.id}
                            aria-controls={'security-audit-metadata-' + event.id}
                            onClick={() => setExpanded(current => current === event.id ? null : event.id)}>
                            {expanded === event.id ? 'Hide' : 'View'} <ChevronDown size={14} aria-hidden />
                          </button>
                        </td>
                      </tr>
                      {expanded === event.id && (
                        <tr>
                          <td colSpan={6}>
                            <div id={'security-audit-metadata-' + event.id} className="space-y-2">
                              <p className="text-xs font-semibold text-muted">Event metadata · {event.id}</p>
                              <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-bg p-4 text-xs">{JSON.stringify(event.metadata ?? {}, null, 2)}</pre>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <ol className="space-y-3 md:hidden">
            {filtered.map(event => (
              <li key={event.id} className="rounded-2xl border border-line bg-card p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold capitalize">{eventLabel(event.event_type)}</p>
                    <p className="mt-1 break-all text-[11px] text-muted">{event.id}</p>
                  </div>
                  <time className="shrink-0 text-xs text-muted">{formatDate(event.created_at)}</time>
                </div>
                <p className="mt-3 text-sm leading-relaxed">{event.reason}</p>
                <dl className="mt-3 grid gap-3 border-t border-line pt-3 text-xs sm:grid-cols-2">
                  <div><dt className="text-muted">Actor</dt><dd className="mt-1 break-all font-medium">{event.actor_user_id}</dd></div>
                  <div><dt className="text-muted">Target</dt><dd className="mt-1 break-all font-medium">{event.target_user_id ?? '—'}</dd></div>
                </dl>
                <button type="button" className="action-link mt-3 min-h-11" aria-expanded={expanded === event.id}
                  aria-controls={'security-audit-metadata-' + event.id}
                  onClick={() => setExpanded(current => current === event.id ? null : event.id)}>
                  {expanded === event.id ? 'Hide event metadata' : 'View event metadata'} <ChevronDown size={14} aria-hidden />
                </button>
                {expanded === event.id && (
                  <pre id={'security-audit-metadata-' + event.id} className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-bg p-3 text-xs">{JSON.stringify(event.metadata ?? {}, null, 2)}</pre>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="text-xs leading-relaxed text-muted">
        Scope: this explorer filters the latest 100 records returned by the existing owner-authorized security-audit RPC. Search, sort and event-type filters apply only to those loaded records; this is not an unbounded historical search. The ledger is append-only and separate from Salon branch audit logs.
      </p>
    </section>
  );
}
