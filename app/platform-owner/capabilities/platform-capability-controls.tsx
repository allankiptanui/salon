'use client';

import { useMemo, useState } from 'react';
import {
  grantPlatformCapabilityAction,
  revokePlatformCapabilityAction
} from '../actions';

type User = {
  id: string;
  name: string;
  email: string | null;
  profileRole: string;
};

type Grant = {
  id: string;
  user_id: string;
  capability: 'marketplace_moderator' | 'catalogue_editor';
  granted_by: string;
  granted_at: string;
  grant_reason: string;
  revoked_by: string | null;
  revoked_at: string | null;
  revocation_reason: string | null;
};

const CAPABILITIES = [
  { value: 'marketplace_moderator', label: 'Marketplace moderator' }
] as const;

function timestamp(value: string | null) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-KE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Nairobi'
  }).format(parsed);
}

function capabilityLabel(value: Grant['capability']) {
  return value === 'marketplace_moderator' ? 'Marketplace moderator' : 'Legacy catalogue editor';
}

function Metric({ label, value, detail }: { label: string; value: number; detail: string }) {
  return (
    <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4 shadow-sm">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{new Intl.NumberFormat('en-KE').format(value)}</p>
      <p className="mt-1 text-[11px] text-muted">{detail}</p>
    </article>
  );
}

export function PlatformCapabilityControls({ users, grants }: { users: User[]; grants: Grant[] }) {
  const [accountSearch, setAccountSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const active = useMemo(() => grants.filter(grant => !grant.revoked_at), [grants]);
  const history = useMemo(() => grants
    .filter(grant => Boolean(grant.revoked_at))
    .sort((a, b) => new Date(b.revoked_at ?? 0).getTime() - new Date(a.revoked_at ?? 0).getTime()), [grants]);
  const userById = useMemo(() => new Map(users.map(user => [user.id, user])), [users]);
  const eligibleUsers = useMemo(() => {
    const term = accountSearch.trim().toLocaleLowerCase('en');
    if (!term) return users;
    return users.filter(user => [user.name, user.email ?? '', user.profileRole, user.id]
      .some(value => value.toLocaleLowerCase('en').includes(term)));
  }, [users, accountSearch]);
  const visibleHistory = useMemo(() => {
    const term = historySearch.trim().toLocaleLowerCase('en');
    if (!term) return history;
    return history.filter(grant => {
      const user = userById.get(grant.user_id);
      return [user?.name ?? '', user?.email ?? '', grant.user_id, grant.capability,
        grant.grant_reason, grant.revocation_reason ?? '', grant.granted_by, grant.revoked_by ?? '']
        .some(value => value.toLocaleLowerCase('en').includes(term));
    });
  }, [history, historySearch, userById]);

  const moderatorGrants = active.filter(grant => grant.capability === 'marketplace_moderator').length;
  const legacyGrants = active.filter(grant => grant.capability === 'catalogue_editor').length;

  return (
    <div className="mt-6 space-y-6">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Platform-level authorization</p>
        <h2 className="mt-1 font-display text-2xl font-semibold">Capability governance</h2>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">
          These grants are attached to a Lilland identity, not to a Salon role or branch membership. They do not assign subscription plans, features, quotas or entitlements.
        </p>
      </div>

      <section aria-label="Platform capability summary" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric label="Eligible accounts" value={users.length} detail="Active profiles in current owner result" />
        <Metric label="Active capability grants" value={active.length} detail="Current non-revoked grant records" />
        <Metric label="Marketplace moderators" value={moderatorGrants} detail="Grantable platform capability" />
        <Metric label="Legacy catalogue editors" value={legacyGrants} detail="Visible for revocation only" />
      </section>

      <section className="overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
        <div className="border-b border-line bg-[#172B2A] px-4 py-4 text-white sm:px-5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#D8C49B]">Controlled grant</p>
          <h3 className="mt-1 text-lg font-semibold">Grant a platform capability</h3>
          <p className="mt-1 max-w-3xl text-sm text-white/70">
            Marketplace moderation is the only capability that can be newly granted here. Catalogue editor grants are legacy records and cannot be newly created.
          </p>
        </div>
        <div className="p-4 sm:p-5">
          {!users.length ? (
            <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">No eligible active accounts are available in the current owner result.</p>
          ) : (
            <form action={grantPlatformCapabilityAction} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium" htmlFor="capability-account-search">
                  Find an account
                  <input id="capability-account-search" type="search" value={accountSearch}
                    onChange={event => setAccountSearch(event.target.value)}
                    className="field mt-1 w-full" placeholder="Name, email, profile role or ID" />
                  <span className="mt-1 block text-[11px] font-normal text-muted">{eligibleUsers.length} matching accounts · {users.length} eligible accounts loaded</span>
                </label>
                <label className="text-sm font-medium" htmlFor="capability-user-id">
                  Account
                  <select id="capability-user-id" name="userId" required className="field mt-1 w-full" disabled={eligibleUsers.length === 0}>
                    {eligibleUsers.map(user => (
                      <option key={user.id} value={user.id}>
                        {user.name} · {user.email ?? user.profileRole} · {user.id.slice(0, 8)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-medium sm:col-span-2" htmlFor="capability-name">
                  Capability
                  <select id="capability-name" name="capability" required className="field mt-1 w-full" defaultValue="marketplace_moderator">
                    {CAPABILITIES.map(capability => (
                      <option key={capability.value} value={capability.value}>{capability.label}</option>
                    ))}
                  </select>
                </label>
              </div>
              {eligibleUsers.length === 0 && (
                <p className="rounded-xl border border-line bg-surface p-3 text-sm text-muted">No eligible account matches this search. Clear or change the account search to continue.</p>
              )}
              <label className="block text-sm font-medium" htmlFor="capability-grant-reason">
                Grant reason
                <textarea id="capability-grant-reason" name="reason" required minLength={12} maxLength={1000} rows={3}
                  className="field mt-1 w-full" placeholder="Explain why this account needs Marketplace moderation authority." />
              </label>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted">A reason is required. The server action and database RPC re-check Platform Owner authority and record the grant.</p>
                <button type="submit" className="btn min-h-11" disabled={eligibleUsers.length === 0}>Grant Marketplace moderator</button>
              </div>
            </form>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Current state</p>
            <h3 className="mt-1 text-lg font-semibold">Active platform capabilities</h3>
            <p className="mt-1 text-sm text-muted">Revocation requires a recorded reason. Existing grants remain visible even when an account is no longer in the eligible account list.</p>
          </div>
          <span className="rounded-full border border-line px-3 py-1.5 text-xs font-medium">{active.length} active records</span>
        </div>
        {!active.length ? (
          <p className="mt-4 rounded-xl border border-dashed border-line p-5 text-sm text-muted">No additional platform capabilities have been granted.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {active.map(grant => {
              const user = userById.get(grant.user_id);
              const isLegacy = grant.capability === 'catalogue_editor';
              return (
                <li key={grant.id} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{user?.name ?? 'Account not in current eligible list'}</p>
                        <span className={isLegacy ? 'badge border border-warning/25 bg-warning/10 text-warning' : 'badge border border-ok/25 bg-ok/10 text-ok'}>
                          {isLegacy ? 'Legacy grant' : 'Active grant'}
                        </span>
                      </div>
                      <p className="mt-1 break-all text-xs text-muted">{user?.email ?? grant.user_id}</p>
                      <p className="mt-1 text-sm font-medium">{capabilityLabel(grant.capability)}</p>
                      {user && <p className="mt-1 text-xs capitalize text-muted">Profile role: {user.profileRole.replace(/_/g, ' ')}</p>}
                      <p className="mt-3 text-xs text-muted">Granted {timestamp(grant.granted_at)} · By {grant.granted_by}</p>
                      <p className="mt-1 text-sm text-muted">Reason: {grant.grant_reason}</p>
                      {!user && <p className="mt-2 text-xs text-muted">The account is not present in the currently loaded eligible-profile result. Its grant remains visible and can still be revoked.</p>}
                    </div>
                    <span className="inline-flex shrink-0 items-center rounded-full border border-ok/20 bg-ok/5 px-3 py-1 text-xs font-medium text-ok">Not revoked</span>
                  </div>
                  <form action={revokePlatformCapabilityAction} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[minmax(14rem,1fr)_auto] sm:items-end">
                    <input type="hidden" name="userId" value={grant.user_id} />
                    <input type="hidden" name="capability" value={grant.capability} />
                    <label className="text-sm font-medium">
                      Revocation reason
                      <input name="reason" required minLength={12} maxLength={1000} className="field mt-1 w-full"
                        placeholder="Explain why this capability is being revoked." />
                    </label>
                    <button type="submit" className="btn-ghost min-h-11 text-danger">Revoke capability</button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Audit trail</p>
            <h3 className="mt-1 text-lg font-semibold">Revoked capability history</h3>
            <p className="mt-1 text-sm text-muted">Revoked records retain the original grant reason and the later revocation reason.</p>
          </div>
          <span className="rounded-full border border-line px-3 py-1.5 text-xs font-medium">{history.length} revoked records</span>
        </div>
        {history.length > 0 && (
          <label className="mt-4 block max-w-lg text-sm font-medium" htmlFor="capability-history-search">
            Search revoked history
            <input id="capability-history-search" className="field mt-1 w-full" type="search" value={historySearch}
              onChange={event => setHistorySearch(event.target.value)} placeholder="Account, capability, actor or reason" />
          </label>
        )}
        {!history.length ? (
          <p className="mt-4 rounded-xl border border-dashed border-line p-5 text-sm text-muted">No revoked capability records.</p>
        ) : !visibleHistory.length ? (
          <p className="mt-4 rounded-xl border border-line p-4 text-sm text-muted">No revoked records match this search.</p>
        ) : (
          <ol className="mt-4 divide-y divide-line">
            {visibleHistory.map(grant => {
              const user = userById.get(grant.user_id);
              return (
                <li key={grant.id} className="py-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words font-semibold">{user?.name ?? 'Account outside current eligible list'}</p>
                      <p className="mt-1 break-all text-xs text-muted">{user?.email ?? grant.user_id}</p>
                      <p className="mt-1 text-sm">{capabilityLabel(grant.capability)}</p>
                    </div>
                    <span className="badge border border-line bg-canvas text-muted">Revoked</span>
                  </div>
                  <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                    <div><dt className="text-muted">Granted</dt><dd className="mt-1 font-medium">{timestamp(grant.granted_at)} · {grant.granted_by}</dd></div>
                    <div><dt className="text-muted">Revoked</dt><dd className="mt-1 font-medium">{timestamp(grant.revoked_at)} · {grant.revoked_by ?? 'Unknown actor'}</dd></div>
                    <div><dt className="text-muted">Original grant reason</dt><dd className="mt-1 text-sm">{grant.grant_reason}</dd></div>
                    <div><dt className="text-muted">Revocation reason</dt><dd className="mt-1 text-sm">{grant.revocation_reason ?? 'No reason recorded'}</dd></div>
                  </dl>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <p className="text-xs leading-relaxed text-muted">
        Governance boundary: these are platform-level grants only. Subscription feature classification and plan entitlements are managed separately in Subscription Management. Salon roles, branch memberships, inventory permissions and booking permissions are not changed by these controls.
      </p>
    </div>
  );
}
