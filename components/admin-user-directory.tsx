'use client';

import Image from 'next/image';
import { useMemo, useState } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { UserActions } from '@/components/user-actions';
import { GlobalAccountControls } from '@/components/global-account-controls';
import { ReceptionistOnboarding } from '@/components/receptionist-onboarding';

type BranchAccess = { id: string; name: string; active: boolean };
export type AdminDirectoryUser = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  photoUrl: string | null;
  role: string;
  salonInactive: boolean;
  globalSuspended: boolean;
  createdAt: string | null;
  branches: BranchAccess[];
};

const PAGE_SIZE = 24;
const ROLES = ['customer', 'staff', 'receptionist', 'manager', 'admin', 'owner'];

function initials(name: string) {
  return name.trim().split(/\\s+/).slice(0, 2).map(part => part[0] ?? '').join('').toUpperCase() || '?';
}

function joinedDate(value: string | null) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function AdminUserDirectory({ users, currentUserId, canPromoteAdmin, initialQuery = '', initialRole = '', receptionistCandidates, branches }: {
  users: AdminDirectoryUser[];
  currentUserId: string;
  canPromoteAdmin: boolean;
  initialQuery?: string;
  initialRole?: string;
  receptionistCandidates: { id: string; name: string; email: string | null; role: string; receptionistAccess: boolean; branchIds: string[] }[];
  branches: { id: string; name: string; code: string }[];
}) {
  const [query, setQuery] = useState(initialQuery);
  const [role, setRole] = useState(initialRole);
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showReceptionistSetup, setShowReceptionistSetup] = useState(false);
  const [showBranchWorkspace, setShowBranchWorkspace] = useState(false);
  const [branchUserId, setBranchUserId] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return users.filter(user => {
      const matchesQuery = !q || [user.name, user.email, user.phone].some(value => (value ?? '').toLocaleLowerCase().includes(q));
      const matchesRole = !role || user.role === role;
      const matchesStatus = status === 'all'
        || (status === 'active' && !user.salonInactive && !user.globalSuspended)
        || (status === 'salon-inactive' && user.salonInactive && !user.globalSuspended)
        || (status === 'globally-suspended' && user.globalSuspended);
      return matchesQuery && matchesRole && matchesStatus;
    });
  }, [users, query, role, status]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const selected = users.find(user => user.id === selectedId) ?? null;
  const branchUsers = users.filter(user => user.role === 'manager' || user.role === 'receptionist');
  const branchUser = branchUsers.find(user => user.id === branchUserId) ?? branchUsers[0] ?? null;

  function resetPage(action: () => void) {
    action();
    setPage(1);
  }

  return (
    <section className="space-y-5" aria-label="Salon user directory">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold">User directory</h2>
          <p className="mt-1 text-sm text-muted">Select a person to review their account and manage access.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-1 text-sm text-muted">{filtered.length} of {users.length} users</p>
          <button type="button" className="btn-ghost" onClick={() => setShowBranchWorkspace(true)}>Manage branch access</button>
          <button type="button" className="btn" onClick={() => setShowReceptionistSetup(true)}>Add receptionist</button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <label>
          <span className="sr-only">Search users by name, email or phone</span>
          <input className="field" type="search" value={query} onChange={event => resetPage(() => setQuery(event.target.value))} placeholder="Search name, email or phone" />
        </label>
        <label>
          <span className="sr-only">Filter by role</span>
          <select className="field !w-full sm:!w-auto" value={role} onChange={event => resetPage(() => setRole(event.target.value))}>
            <option value="">All roles</option>
            {ROLES.map(item => <option key={item} value={item}>{item.charAt(0).toUpperCase() + item.slice(1)}</option>)}
          </select>
        </label>
        <label>
          <span className="sr-only">Filter by access status</span>
          <select className="field !w-full sm:!w-auto" value={status} onChange={event => resetPage(() => setStatus(event.target.value))}>
            <option value="all">All statuses</option>
            <option value="active">Active access</option>
            <option value="salon-inactive">Salon access inactive</option>
            <option value="globally-suspended">Globally suspended</option>
          </select>
        </label>
      </div>

      {!filtered.length ? (
        <div className="card py-12 text-center">
          <p className="font-medium">No users found</p>
          <p className="mt-1 text-sm text-muted">Try another name, role or access-status filter.</p>
          <button type="button" className="btn-ghost mt-3" onClick={() => { setQuery(''); setRole(''); setStatus('all'); setPage(1); }}>Clear filters</button>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
          {visible.map(user => (
            <button key={user.id} type="button" onClick={() => setSelectedId(user.id)}
              className="group flex min-w-0 flex-col items-center gap-2 rounded-2xl border border-transparent p-3 text-center transition hover:border-line hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              aria-label={`Open access profile for ${user.name}`}>
              <span className="relative block h-16 w-16 overflow-hidden rounded-full bg-brand/10 ring-1 ring-fg/10 transition group-hover:ring-2 group-hover:ring-brand sm:h-20 sm:w-20">
                {user.photoUrl
                  ? <Image src={user.photoUrl} alt="" fill sizes="80px" unoptimized className="object-cover" />
                  : <span className="flex h-full w-full items-center justify-center text-lg font-semibold text-brand">{initials(user.name)}</span>}
                {(user.salonInactive || user.globalSuspended) && <span className="absolute inset-0 rounded-full bg-black/35" />}
              </span>
              <span className="w-full truncate text-sm font-medium">{user.name}</span>
            </button>
          ))}
        </div>
      )}

      {filtered.length > 0 && (
        <div className="flex items-center justify-between border-t border-line pt-3 text-sm">
          <button type="button" className="btn-ghost" disabled={safePage <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}>Previous</button>
          <span className="text-xs text-muted">Page {safePage} of {pageCount}</span>
          <button type="button" className="btn-ghost" disabled={safePage >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))}>Next</button>
        </div>
      )}

      <Dialog open={!!selected} onClose={() => setSelectedId(null)} labelledBy="admin-user-profile-title" variant="full">
        {selected && (
          <div className="max-h-[94dvh] overflow-y-auto rounded-3xl border border-line bg-canvas p-4 shadow-lifted sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4 border-b border-line pb-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="relative block h-16 w-16 shrink-0 overflow-hidden rounded-full bg-brand/10 ring-1 ring-fg/10">
                  {selected.photoUrl
                    ? <Image src={selected.photoUrl} alt="" fill sizes="64px" unoptimized className="object-cover" />
                    : <span className="flex h-full w-full items-center justify-center text-lg font-semibold text-brand">{initials(selected.name)}</span>}
                </span>
                <div className="min-w-0">
                  <h2 id="admin-user-profile-title" className="truncate font-display text-xl font-semibold">{selected.name}</h2>
                  <p className="truncate text-sm text-muted">{selected.email ?? 'No email on file'}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <span className="rounded-full border border-line px-2.5 py-1 text-xs capitalize">{selected.role}</span>
                    <span className={`rounded-full px-2.5 py-1 text-xs ${selected.globalSuspended || selected.salonInactive ? 'bg-danger/10 text-danger' : 'bg-ok/10 text-ok'}`}>
                      {selected.globalSuspended ? 'Globally suspended' : selected.salonInactive ? 'Salon access inactive' : 'Active'}
                    </span>
                  </div>
                </div>
              </div>
              <button type="button" className="btn-ghost shrink-0" onClick={() => setSelectedId(null)} aria-label="Close user profile">Close</button>
            </div>

            <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <section className="card space-y-3">
                <h3 className="font-semibold">Account information</h3>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                  <dt className="text-muted">Email</dt><dd className="break-all text-right">{selected.email ?? '—'}</dd>
                  <dt className="text-muted">Phone</dt><dd className="text-right">{selected.phone ?? '—'}</dd>
                  <dt className="text-muted">Joined</dt><dd className="text-right">{joinedDate(selected.createdAt)}</dd>
                  <dt className="text-muted">Branch access</dt><dd className="text-right">{selected.branches.filter(branch => branch.active).length} active</dd>
                </dl>
                {selected.branches.length > 0 && (
                  <div className="border-t border-line pt-3">
                    <p className="mb-2 text-xs font-medium text-muted">Assigned branches</p>
                    <div className="flex flex-wrap gap-2">
                      {selected.branches.map(branch => <span key={branch.id} className={`rounded-full border px-2.5 py-1 text-xs ${branch.active ? 'border-ok/40 bg-ok/10' : 'border-line text-muted'}`}>{branch.name}{branch.active ? '' : ' · inactive'}</span>)}
                    </div>
                  </div>
                )}
              </section>

              <section className="card space-y-4">
                <div>
                  <h3 className="font-semibold">Access management</h3>
                  <p className="mt-1 text-sm text-muted">Role, salon access and platform access are managed separately.</p>
                </div>
                {selected.id === currentUserId ? (
                  <p className="rounded-xl bg-brand/5 p-3 text-sm text-muted">This is your account. Self-role changes and self-suspension are blocked.</p>
                ) : selected.role === 'owner' || (selected.role === 'admin' && !canPromoteAdmin) ? (
                  <p className="rounded-xl bg-fg/5 p-3 text-sm text-muted">Protected account. Only the salon owner can manage admin-level access; the owner account cannot be changed here.</p>
                ) : (
                  <>
                    <UserActions id={selected.id} name={selected.name} role={selected.role} suspended={selected.salonInactive} canPromoteAdmin={canPromoteAdmin} />
                    <div className="border-t border-line pt-3">
                      <GlobalAccountControls userId={selected.id} role={selected.role} globalSuspended={selected.globalSuspended} canGlobalSuspend={false} branches={selected.branches} showGlobalControls={false} showBranchAccess={false} />
                    </div>
                  </>
                )}
              </section>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog open={showReceptionistSetup} onClose={() => setShowReceptionistSetup(false)} labelledBy="receptionist-setup-title" variant="center">
        <div className="max-h-[90dvh] overflow-y-auto p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div><h2 id="receptionist-setup-title" className="font-display text-xl font-semibold">Receptionist access</h2><p className="text-sm text-muted">Grant or remove the role using an existing salon account.</p></div>
            <button type="button" className="btn-ghost shrink-0" onClick={() => setShowReceptionistSetup(false)}>Close</button>
          </div>
          <ReceptionistOnboarding candidates={receptionistCandidates} branches={branches} />
        </div>
      </Dialog>

      <Dialog open={showBranchWorkspace} onClose={() => setShowBranchWorkspace(false)} labelledBy="branch-access-title" variant="drawer">
        <div className="flex h-full flex-col overflow-y-auto p-5">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div><h2 id="branch-access-title" className="font-display text-xl font-semibold">Branch access</h2><p className="mt-1 text-sm text-muted">Manage branch assignments independently from salon-wide and global account access.</p></div>
            <button type="button" className="btn-ghost shrink-0" onClick={() => setShowBranchWorkspace(false)}>Close</button>
          </div>
          {branchUsers.length ? <>
            <label className="mb-4 block text-sm font-medium" htmlFor="branch-access-user">Select manager or receptionist</label>
            <select id="branch-access-user" className="field w-full" value={branchUser?.id ?? ''} onChange={event => setBranchUserId(event.target.value)}>
              {branchUsers.map(user => <option key={user.id} value={user.id}>{user.name} · {user.role}</option>)}
            </select>
            {branchUser && <div className="mt-5 space-y-3">
              <div><p className="font-medium">{branchUser.name}</p><p className="text-sm text-muted">{branchUser.email ?? 'No email on file'} · {branchUser.role}</p></div>
              <div className="rounded-xl border border-line p-3">
                <p className="mb-2 text-sm font-medium">Assigned branches</p>
                <GlobalAccountControls userId={branchUser.id} role={branchUser.role} globalSuspended={branchUser.globalSuspended} canGlobalSuspend={false} branches={branchUser.branches} showGlobalControls={false} />
              </div>
              <p className="text-xs text-muted">Changes are processed through the existing branch-access endpoint and retain the established authorization and audit trail. Removing a branch assignment does not suspend the person’s salon account or global account.</p>
            </div>}
          </> : <p className="rounded-xl bg-fg/5 p-3 text-sm text-muted">No manager or receptionist accounts are currently available for branch assignment.</p>}
        </div>
      </Dialog>
    </section>
  );
}
