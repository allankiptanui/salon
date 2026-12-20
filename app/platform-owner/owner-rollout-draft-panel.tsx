'use client';

import { useState, type FormEvent } from 'react';
import { saveSubscriptionRolloutDraftAction } from './actions';

type RolloutEvent = {
  event_type: string;
  created_at: string;
  reason: string;
  new_draft: Record<string, unknown>;
};

type RolloutSnapshot = {
  draft: {
    proposed_stage: 'compatibility' | 'pilot' | 'monitoring';
    pilot_percentage: number;
    monitoring_window_minutes: number;
    updated_at: string;
    updated_by: string | null;
    reason: string;
  } | null;
  cohort_count: number;
  recent_events: RolloutEvent[];
  active_enforcement_mode: 'compatibility';
  activation_available: false;
};

type ProviderOption = {
  id: string;
  provider_type: string;
  account_name: string | null;
};

function formatDate(value: string | null | undefined) {
  if (!value) return 'Not yet changed';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? 'Not available'
    : new Intl.DateTimeFormat('en-KE', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Africa/Nairobi'
      }).format(parsed);
}

export function OwnerRolloutDraftPanel({
  snapshot,
  providers,
  selectedProviderIds
}: {
  snapshot: RolloutSnapshot | null;
  providers: ProviderOption[];
  selectedProviderIds: string[];
}) {
  const draft = snapshot?.draft;
  const [stage, setStage] = useState<'compatibility' | 'pilot' | 'monitoring'>(
    draft?.proposed_stage ?? 'compatibility'
  );
  const [pilotPercentage, setPilotPercentage] = useState(draft?.pilot_percentage ?? 0);
  const selected = new Set(selectedProviderIds);

  function confirmSave(event: FormEvent<HTMLFormElement>) {
    if (!window.confirm('Save this rollout proposal only? Enforcement will remain OFF and no provider access will change.')) {
      event.preventDefault();
    }
  }

  return (
    <section className="mt-10" aria-labelledby="rollout-draft-heading">
      <div className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="rollout-draft-heading" className="text-lg font-semibold">Staged rollout plan</h2>
            <p className="mt-1 text-sm text-muted">
              Owner-controlled proposal storage. Saving a proposal does not change provider access.
            </p>
          </div>
          <span className="rounded-full border border-danger/30 bg-danger/5 px-3 py-1.5 text-xs font-semibold text-danger">
            ENFORCEMENT OFF
          </span>
        </div>

        {!draft ? (
          <p role="alert" className="mt-4 text-sm text-danger">
            The rollout draft could not be loaded. No rollout action is available.
          </p>
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl bg-canvas p-3">
                <p className="text-xs text-muted">Proposed stage</p>
                <p className="mt-1 font-semibold capitalize">{draft.proposed_stage}</p>
              </div>
              <div className="rounded-xl bg-canvas p-3">
                <p className="text-xs text-muted">Proposed pilot share</p>
                <p className="mt-1 font-semibold tabular-nums">{draft.pilot_percentage}%</p>
              </div>
              <div className="rounded-xl bg-canvas p-3">
                <p className="text-xs text-muted">Monitoring window</p>
                <p className="mt-1 font-semibold tabular-nums">{draft.monitoring_window_minutes} minutes</p>
              </div>
              <div className="rounded-xl bg-canvas p-3">
                <p className="text-xs text-muted">Selected providers</p>
                <p className="mt-1 font-semibold tabular-nums">{snapshot.cohort_count}</p>
              </div>
            </div>
            <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">Last draft update</dt>
                <dd>{formatDate(draft.updated_at)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Draft rationale</dt>
                <dd>{draft.reason}</dd>
              </div>
            </dl>

            <form action={saveSubscriptionRolloutDraftAction} onSubmit={confirmSave} className="mt-6 space-y-4 border-t border-line pt-5">
              <div>
                <label htmlFor="rollout-stage" className="mb-1 block text-sm font-medium">Proposed stage</label>
                <select
                  id="rollout-stage"
                  name="proposedStage"
                  value={stage}
                  onChange={event => setStage(event.target.value as typeof stage)}
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm"
                >
                  <option value="compatibility">Compatibility (no pilot)</option>
                  <option value="pilot">Pilot proposal</option>
                  <option value="monitoring">Monitoring proposal</option>
                </select>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="rollout-percentage" className="mb-1 block text-sm font-medium">Proposed pilot percentage</label>
                  <input
                    id="rollout-percentage"
                    name="pilotPercentage"
                    type="number"
                    min={stage === 'compatibility' ? 0 : 1}
                    max={100}
                    step={1}
                    required
                    value={stage === 'compatibility' ? 0 : pilotPercentage}
                    onChange={event => setPilotPercentage(Number(event.target.value))}
                    disabled={stage === 'compatibility'}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label htmlFor="rollout-window" className="mb-1 block text-sm font-medium">Monitoring window (minutes)</label>
                  <input
                    id="rollout-window"
                    name="monitoringWindowMinutes"
                    type="number"
                    min={60}
                    max={10080}
                    step={1}
                    required
                    defaultValue={draft.monitoring_window_minutes}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <fieldset className="rounded-xl border border-line p-3">
                <legend className="px-1 text-sm font-medium">Provider cohort (maximum 100 active accounts)</legend>
                {providers.length === 0 ? (
                  <p className="text-sm text-muted">No active provider accounts are available to select.</p>
                ) : (
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {providers.map(provider => (
                      <label key={provider.id} className="flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="providerAccountIds"
                          value={provider.id}
                          defaultChecked={selected.has(provider.id)}
                          disabled={stage === 'compatibility'}
                          className="mt-1"
                        />
                        <span>
                          <span className="block font-medium">{provider.account_name || `${provider.provider_type} provider`}</span>
                          <span className="block text-xs text-muted">{provider.provider_type} · {provider.id.slice(0, 8)}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                <p className="mt-2 text-xs text-muted">
                  Compatibility stage requires an empty cohort. Pilot and monitoring proposals require at least one selected provider.
                </p>
              </fieldset>

              <div>
                <label htmlFor="rollout-reason" className="mb-1 block text-sm font-medium">Reason for this draft change</label>
                <textarea
                  id="rollout-reason"
                  name="reason"
                  minLength={12}
                  maxLength={1000}
                  required
                  rows={3}
                  placeholder="Explain why this rollout proposal is being changed (12–1000 characters)."
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm"
                />
              </div>

              <button type="submit" className="rounded-lg bg-foreground px-4 py-2.5 text-sm font-semibold text-background">
                Save rollout draft
              </button>
              <p className="text-xs text-muted">
                Saving records a proposal and audit rationale only. It cannot activate enforcement or restrict providers.
              </p>
            </form>
          </>
        )}

        <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
          Effective mode: compatibility. Cohort membership is stored for planning only. There is no activation,
          enforcement, automatic traffic sampling, provider restriction or rollback action in this sequence.
        </p>

        <div className="mt-4">
          <h3 className="text-sm font-semibold">Rollout draft audit history</h3>
          {!snapshot?.recent_events?.length ? (
            <p className="mt-2 text-sm text-muted">No rollout draft changes recorded.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {snapshot.recent_events.map((event, index) => (
                <li key={`${event.created_at}-${index}`} className="py-2">
                  <div className="flex flex-wrap justify-between gap-2 text-sm">
                    <span>{event.event_type}</span>
                    <time className="text-xs text-muted">{formatDate(event.created_at)}</time>
                  </div>
                  <p className="mt-1 text-xs text-muted">{event.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
