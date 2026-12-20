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

export function OwnerRolloutDraftPanel({ snapshot }: { snapshot: RolloutSnapshot | null }) {
  const draft = snapshot?.draft;
  const stage = draft?.proposed_stage ?? 'compatibility';

  return (
    <section className="mt-10" aria-labelledby="rollout-draft-heading">
      <div className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="rollout-draft-heading" className="text-lg font-semibold">Staged rollout plan</h2>
            <p className="mt-1 text-sm text-muted">
              Owner-controlled proposal storage. A saved proposal does not change provider access.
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
                <p className="mt-1 font-semibold capitalize">{stage}</p>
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
                <p className="mt-1 font-semibold tabular-nums">{snapshot?.cohort_count ?? 0}</p>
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
