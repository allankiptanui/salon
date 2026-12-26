import { createSubscriptionPlanVersionAction } from './actions';

export function OwnerPriceVersionControls({
  planId,
  planName,
  defaultTrialDays = 7
}: {
  planId: string;
  planName: string;
  defaultTrialDays?: number;
}) {
  return (
    <form
      action={createSubscriptionPlanVersionAction}
      className="mt-4 grid gap-3 rounded-xl border border-line bg-canvas p-3 sm:grid-cols-2"
    >
      <div className="sm:col-span-2">
        <h4 className="text-sm font-semibold">Set subscription price · {planName}</h4>
        <p className="mt-1 text-xs text-muted">
          Platform-owner only. The new immutable version is unpublished. Paid-plan trial duration is owner-configurable for future price versions (default seven days); Free is monthly, KES 0, has no trial and has no sales end date.
        </p>
      </div>
      <input type="hidden" name="planId" value={planId} />
      {defaultTrialDays === 0 ? (
        <>
          <input type="hidden" name="billingInterval" value="monthly" />
          <div className="text-sm">Billing interval<p className="input mt-1 w-full bg-canvas text-muted">Monthly (Free plan)</p></div>
        </>
      ) : (
        <label className="text-sm">
          Billing interval
          <select name="billingInterval" className="input mt-1 w-full" defaultValue="monthly" required>
            <option value="monthly">Monthly</option>
            <option value="annual">Annual</option>
          </select>
        </label>
      )}
      {defaultTrialDays === 0 ? (
        <>
          <input type="hidden" name="trialDays" value="0" />
          <div className="text-sm">Trial term<p className="input mt-1 w-full bg-canvas text-muted">No trial (Free plan)</p></div>
        </>
      ) : (
        <label className="text-sm">
          Trial duration (days)
          <input
            name="trialDays"
            className="input mt-1 w-full"
            type="number"
            min="0"
            max="90"
            step="1"
            defaultValue={defaultTrialDays}
            required
          />
          <span className="mt-1 block text-xs text-muted">Default: seven days. The value applies only to this new price version; existing trials are unchanged.</span>
        </label>
      )}
      {defaultTrialDays === 0 ? (
        <>
          <input type="hidden" name="amountKes" value="0" />
          <div className="text-sm">Subscription amount<p className="input mt-1 w-full bg-canvas text-muted">KES 0.00 (Free plan)</p></div>
        </>
      ) : (
        <label className="text-sm">
          Subscription amount (KES)
          <input
            name="amountKes"
            className="input mt-1 w-full"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            placeholder="Enter owner-approved amount"
            required
          />
        </label>
      )}
      <label className="text-sm">
        Sales start (Africa/Nairobi)
        <input name="salesStartsAt" className="input mt-1 w-full" type="datetime-local" />
      </label>
      {defaultTrialDays === 0 ? (
        <p className="text-xs text-muted">Free fallback price versions have no sales end date so active trials always have a valid fallback.</p>
      ) : (
        <label className="text-sm">
          Sales end (optional, Africa/Nairobi)
          <input name="salesEndsAt" className="input mt-1 w-full" type="datetime-local" />
        </label>
      )}
      <p className="text-xs text-muted sm:col-span-2">Leave the start blank to start immediately. Sales-window values are interpreted in Africa/Nairobi time.</p>
      <label className="text-sm sm:col-span-2">
        Reason for setting this price
        <textarea
          name="reason"
          className="input mt-1 w-full"
          rows={2}
          minLength={12}
          maxLength={1000}
          required
          placeholder="Record the commercial reason for this price version."
        />
      </label>
      <div className="sm:col-span-2">
        <p className="text-xs text-muted">Currency: KES · Paid trial duration: owner-configurable from 0 to 90 days (default seven). Free plans have no trial. Price versions cannot be edited after creation.</p>
        <button type="submit" className="btn mt-3">Create unpublished price version</button>
      </div>
    </form>
  );
}
