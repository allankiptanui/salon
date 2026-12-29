'use client';

import { Fragment, useMemo, useState } from 'react';
import { Search, X, ChevronDown, ShieldCheck } from 'lucide-react';

export type PlatformSecurityAuditEvent = {
  id: string;
  actor_user_id: string;
  target_user_id: string | null;
  event_type: string;
  reason: string;
  metadata: unknown;
  created_at: string;
};

function formatDate(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-KE', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi'
  }).format(parsed);
}

export function PlatformSecurityAuditExplorer({ events }: { events: PlatformSecurityAuditEvent[] }) {
  const [query, setQuery] = useState('');
  const [eventType, setEventType] = useState('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const types = useMemo(() => [...new Set(events.map((event) => event.event_type))].sort(), [events]);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return events.filter((event) => {
      const matchesType = eventType === 'all' || event.event_type === eventType;
      const searchable = [
        event.id, event.event_type, event.actor_user_id, event.target_user_id ?? '', event.reason
      ].join(' ').toLowerCase();
      return matchesType && (!term || searchable.includes(term));
    });
  }, [events, query, eventType]);

  if (events.length === 0) {
    return (
      <div className="card px-6 py-12 text-center">
        <ShieldCheck size={30} aria-hidden className="mx-auto text-muted" />
        <h2 className="mt-3 font-semibold">No platform security events recorded</h2>
        <p className="mx-auto mt-1 max-w-lg text-sm text-muted">The current audit query returned no recent capability or global-account events.</p>
      </div>
    );
  }

  return (
    <section aria-label="Security event explorer" className="space-y-4">
      <div className="rounded-2xl border border-line bg-card p-4 sm:p-5">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_16rem]">
          <label className="text-sm font-medium" htmlFor="security-audit-search">
            Search recent events
            <span className="relative mt-1 block">
              <Search size={17} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input id="security-audit-search" className="field pl-10" type="search" value={query}
                onChange={(event) => setQuery(event.target.value)} placeholder="Event, actor, target, reason or event ID" />
            </span>
          </label>
          <label className="text-sm font-medium" htmlFor="security-audit-type">
            Event type
            <select id="security-audit-type" className="field mt-1" value={eventType} onChange={(event) => setEventType(event.target.value)}>
              <option value="all">All event types</option>
              {types.map((type) => <option value={type} key={type}>{type}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <p className="text-sm" aria-live="polite"><strong>{filtered.length}</strong> <span className="text-muted">of {events.length} returned events</span></p>
          {(query || eventType !== 'all') && <button type="button" className="action-link" onClick={() => { setQuery(''); setEventType('all'); }}><X size={14} aria-hidden /> Clear filters</button>}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card px-6 py-10 text-center">
          <p className="font-semibold">No matching audit events</p>
          <p className="mt-1 text-sm text-muted">Try another term or clear the event-type filter.</p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-2xl border border-line bg-card md:block">
            <div className="table-wrap rounded-none border-0">
              <table className="table-clean min-w-[900px]">
                <thead><tr><th scope="col">Event</th><th scope="col">Actor</th><th scope="col">Target</th><th scope="col">Reason</th><th scope="col">When</th><th scope="col">Details</th></tr></thead>
                <tbody>
                  {filtered.map((event) => (
                    <Fragment key={event.id}>
                      <tr key={event.id}>
                        <td><span className="font-medium">{event.event_type}</span><span className="mt-1 block text-[11px] text-muted">{event.id}</span></td>
                        <td className="max-w-36 break-all text-xs">{event.actor_user_id}</td>
                        <td className="max-w-36 break-all text-xs">{event.target_user_id ?? '—'}</td>
                        <td className="max-w-64 whitespace-normal text-sm">{event.reason}</td>
                        <td className="whitespace-nowrap text-xs text-muted">{formatDate(event.created_at)}</td>
                        <td><button type="button" className="action-link" aria-expanded={expanded === event.id} onClick={() => setExpanded((current) => current === event.id ? null : event.id)}>{expanded === event.id ? 'Hide' : 'View'} <ChevronDown size={14} aria-hidden /></button></td>
                      </tr>
                      {expanded === event.id && (
                        <tr key={event.id + '-metadata'}>
                          <td colSpan={6}><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-bg p-4 text-xs">{JSON.stringify(event.metadata, null, 2)}</pre></td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <ol className="space-y-3 md:hidden">
            {filtered.map((event) => (
              <li key={event.id} className="card !p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="font-semibold">{event.event_type}</span>
                  <time className="text-xs text-muted">{formatDate(event.created_at)}</time>
                </div>
                <p className="mt-2 text-sm">{event.reason}</p>
                <dl className="mt-3 grid gap-2 text-xs">
                  <div><dt className="text-muted">Actor</dt><dd className="mt-0.5 break-all font-medium">{event.actor_user_id}</dd></div>
                  <div><dt className="text-muted">Target</dt><dd className="mt-0.5 break-all font-medium">{event.target_user_id ?? '—'}</dd></div>
                </dl>
                <button type="button" className="action-link mt-3" aria-expanded={expanded === event.id} onClick={() => setExpanded((current) => current === event.id ? null : event.id)}>
                  {expanded === event.id ? 'Hide metadata' : 'View metadata'} <ChevronDown size={14} aria-hidden />
                </button>
                {expanded === event.id && <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-bg p-3 text-xs">{JSON.stringify(event.metadata, null, 2)}</pre>}
                <p className="mt-2 text-[11px] text-muted">Event ID · {event.id}</p>
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="text-xs text-muted">
        This explorer filters the maximum 100 most recent records returned by the existing security-audit RPC. It does not provide an unbounded historical search.
      </p>
    </section>
  );
}
