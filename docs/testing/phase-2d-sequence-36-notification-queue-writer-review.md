# Phase 2D Sequence 36 — notification delivery and queue lifecycle review

**Scope:** Notification dispatch/retry, queue status, appointment offers, invitation reissue and public queue token access.

## Findings

- Dispatch endpoint requires an exact bearer secret before creating the service-role client. Claim RPCs for salon, independent-provider and guest jobs are service-role-only and use row locks with `FOR UPDATE SKIP LOCKED` to prevent concurrent workers claiming the same job.
- Salon notification claims honor channel opt-out and transactional/marketing consent. Guest claim expires stale invitation jobs before claiming and requires the associated invite and slot hold to remain valid. Independent delivery worker handles ambiguous provider submission outcomes conservatively and preserves callback replay/recovery.
- Queue transitions derive actor from verified session at the route, check role and branch assignment, then the RPC locks the queue entry, checks membership and branch access, validates legal state transition and releases held slots/invitations when an offer is returned, left or cancelled.
- Offer creation locks queue entry, validates branch service/stylist/service qualification, takes per-stylist advisory transaction lock, checks available slot and held-slot overlap, creates hold/invite, updates queue and writes audit. Reissue locks queue entry and active hold, invalidates old unconsumed token and creates a fresh token hash.
- Public queue lookup uses a high-entropy access token hash, rate limits by token hash, checks expiry and returns only limited queue status fields.
- **Confirmed authorization scope gap:** `app/api/v1/notifications/retry/route.ts` permits any session with salon role `admin` to request `jobType='independent'`. Unlike salon and guest jobs, the independent-job lookup and update filter only by job ID and status; it does not verify that the admin is a platform administrator or is authorized for the job's `provider_account_id`. It then writes an audit event under the caller's salon ID. Because `getSession()` maps any active salon owner/admin membership to role `admin`, a salon administrator can potentially requeue another independent provider's failed/suppressed message. This is a cross-provider authorization defect and a possible unauthorized external-message trigger.
- `claim_independent_notification_delivery_jobs` still checks deprecated `auth.role()`; its EXECUTE grant is service-role-only, so this is a maintenance/deprecation item rather than an observed direct user-call path.

## Required remediation

1. Restrict independent retry to an explicitly authorized platform-admin path, or resolve and verify active owner/admin membership in the job's provider account before any update.
2. Write the audit event against a verified platform/provider scope, not the arbitrary caller salon.
3. Add tests proving a salon admin cannot requeue a different provider's message, while an authorized provider/platform operator can.
4. Replace deprecated `auth.role()` in the worker claim routine only in a separately tested hardening change; preserve service-role-only execution and worker claim semantics.

## Enforcement boundary

Notification dispatch, retry, callback processing, delivery status recovery and queue/invitation expiry are transactional obligations. Do not subscription-gate delivery retries, provider callbacks, customer cancellation or cleanup of expired holds. Do not activate external message providers or scheduled dispatch as part of this audit.

**Outcome:** Cross-provider independent notification retry was a confirmed P1 finding and is remediated in Phase 2D Sequence 38. The route now authenticates provider-only identities from verified Supabase claims and calls an atomic service-role-only database RPC. The RPC requires an active owner/admin membership on the job's exact provider account, scopes the status update to that account, and writes a provider-account event in the same transaction. Regression source-contract coverage was added. No messages were sent; live database schema/data were not changed.
