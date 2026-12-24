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

function timestamp(value: string) {
  return new Intl.DateTimeFormat('en-KE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Nairobi'
  }).format(new Date(value));
}

export function PlatformCapabilityControls({ users, grants }: { users: User[]; grants: Grant[] }) {
  const active = grants.filter(grant => !grant.revoked_at);
  const history = grants.filter(grant => !!grant.revoked_at);

  return (
    <div className="mt-6 space-y-6">
      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">Grant a platform capability</h2>
        <p className="mt-1 text-sm text-muted">
          Marketplace moderation is the only grantable additional platform capability. Subscription catalogue configuration is exclusively controlled in the owner subscription console.
        </p>
        {!users.length ? (
          <p className="mt-4 text-sm text-muted">No eligible active accounts are available.</p>
        ) : (
          <form action={grantPlatformCapabilityAction} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Account
              <select name="userId" required className="field mt-1 w-full">
                {users.map(user => (
                  <option key={user.id} value={user.id}>
                    {user.name} · {user.email ?? user.profileRole} · {user.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Capability
              <select name="capability" required className="field mt-1 w-full">
                {CAPABILITIES.map(capability => (
                  <option key={capability.value} value={capability.value}>{capability.label}</option>
                ))}
              </select>
            </label>
            <label className="text-sm sm:col-span-2">
              Reason
              <textarea name="reason" required minLength={12} maxLength={1000} rows={3}
                className="field mt-1 w-full" placeholder="Explain why this account needs this specific platform capability." />
            </label>
            <div className="sm:col-span-2">
              <button type="submit" className="btn">Grant capability</button>
            </div>
          </form>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">Active capabilities</h2>
        {!active.length ? (
          <p className="mt-3 text-sm text-muted">No additional platform capabilities have been granted.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {active.map(grant => {
              const user = users.find(item => item.id === grant.user_id);
              return (
                <li key={grant.id} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{user?.name ?? 'Account unavailable'}</p>
                      <p className="mt-1 text-xs text-muted">{grant.capability} · Granted {timestamp(grant.granted_at)}</p>
                      <p className="mt-1 text-xs text-muted">Grant reason: {grant.grant_reason}</p>
                    </div>
                    <span className="rounded-full bg-ok/10 px-3 py-1 text-xs text-ok">Active</span>
                  </div>
                  <form action={revokePlatformCapabilityAction} className="mt-3 grid gap-2 sm:grid-cols-[minmax(14rem,1fr)_auto] sm:items-end">
                    <input type="hidden" name="userId" value={grant.user_id} />
                    <input type="hidden" name="capability" value={grant.capability} />
                    <label className="text-xs text-muted">
                      Revocation reason
                      <input name="reason" required minLength={12} maxLength={1000} className="field mt-1 w-full"
                        placeholder="Explain why this capability is being revoked." />
                    </label>
                    <button type="submit" className="btn-ghost text-danger">Revoke capability</button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">Revoked capability history</h2>
        {!history.length ? (
          <p className="mt-3 text-sm text-muted">No revoked capability records.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {history.map(grant => (
              <li key={grant.id} className="py-3">
                <p className="font-medium">{grant.user_id} · {grant.capability}</p>
                <p className="mt-1 text-xs text-muted">Granted {timestamp(grant.granted_at)} · Revoked {timestamp(grant.revoked_at!)}</p>
                <p className="mt-1 text-xs text-muted">Revocation reason: {grant.revocation_reason}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
