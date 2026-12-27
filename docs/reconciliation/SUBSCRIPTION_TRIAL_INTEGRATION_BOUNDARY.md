# Subscription lifecycle integration boundary review

**Status:** Static review of schema and lifecycle functions; SQL acceptance tests not executed  
**Source branch:** `security/platform-capability-remediation`

## Confirmed design strengths

- The subscription catalogue supports `salon`, `independent`, and `both` audiences.
- `provider_accounts` represents both provider types; `provider_account_can_manage_billing` checks the matching active Salon membership or independent-provider membership and restricts billing management to owner/admin.
- Subscription prices are versioned. Price fields are protected against mutation, and plan-feature mappings are locked after first subscription use.
- Trial activation requires explicit terms acceptance, an authenticated billing manager, an owner-published paid price, a matching published zero-price Free fallback, and a one-time provider trial claim.
- The selected Free fallback version is pinned to the trial claim; conversion creates a zero-price active subscription and a snapshot of its entitlements.
- The lifecycle functions explicitly record that no payment was attempted or collected. The expiry and Free-period workers are service-role/cron-only, use bounded batches and `SKIP LOCKED`, and the conversion is idempotent.
- The owner-configurable trial duration is stored on the price version; the UI defaults to seven days while the database allows an owner-configured duration from 1 to 90 days. Free prices require zero trial days.

## Important release boundary

The current trial lifecycle migration explicitly states that this release has no recurring-payment authorization or gateway writer. Its expiry worker therefore implements the **no-payment-authorization path only**: at trial end it expires the trial and converts the provider to the pinned Free plan without attempting a charge.

That is consistent with keeping M-Pesa/Daraja and other collection paths disabled at this stage. It is not yet sufficient for a future release that supports a successfully settled, explicitly authorized payment before trial end. Before enabling any payment acceptance or recurring authorization, the expiry decision must check authoritative payment/mandate state and must not downgrade an account whose required payment has been successfully settled. Payment callbacks must be verified, idempotent, and reconciled to the provider account/subscription before they can affect lifecycle state.

## Tests and verification

- `provider_subscription_trial_free_fallback_acceptance.sql` is a rollback-only behavioral acceptance script intended for a disposable Supabase database with a platform owner and a provider billing actor. It covers both Salon and Independent provider fixtures, owner-configured trial duration, terms acceptance, Free fallback, idempotency, and preservation checks. It has not been executed in this reconciliation.
- `provider_subscription_trial_free_fallback_structure_acceptance.sql` checks function ACLs, service-role-only worker access, trigger guards, the two active one-minute cron schedules, and Nairobi monthly-boundary behavior. It has not been executed.
- The migration creates the two recurring cron jobs when applied. A schema review must therefore include a deployment/runbook step for job activation, monitoring, failure alerting, and rollback/unscheduling. Do not apply it to a live project as a passive schema-only change.

## Integration disposition

**Candidate for selective integration after test execution and full dependency review.** Preserve the no-charge behavior and the owner-controlled catalogue. Keep payment collection and recurring authorization disabled until their separate acceptance gate is met. Do not seed Bronze/Silver/Gold or Free catalogue rows as part of this migration; the migration creates lifecycle structure, not catalogue offers.
