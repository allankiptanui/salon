# Phase 2D Sequence 54 — approved portfolio media moderation integrity

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** existing Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Finding

The public portfolio media route correctly required an item to be public, approved and consent-confirmed, and also required a discoverable published professional with an active independent provider account and active published service.

The portfolio metadata RLS and existing trigger correctly constrained media paths to the same provider/profile folder and prevented non-admin users from directly approving content. However, the existing `guard_professional_publication_fields()` trigger did not freeze public content fields after approval. An owner could update an already-approved row's `media_path`, `title`, `description` or `media_kind` while leaving `moderation_status='approved'` and `visibility='public'`. Since the public media route signs the path stored on the row, this could replace reviewed media with a newly uploaded, unreviewed file.

This was a confirmed moderation-state integrity gap from the live policy/trigger definitions; no successful live exploit was run. The live table currently has zero portfolio items, so no existing public item was affected.

## Remediation applied

Applied two forward-only migrations:

1. `20261220122729_approved_portfolio_content_immutable_v1`
   - Adds `private.guard_approved_portfolio_content_immutable()`.
   - Adds a BEFORE UPDATE trigger on `professional_portfolio_items` for `title`, `description`, `media_path` and `media_kind`.
   - If the old row is approved, non-platform-admin actors cannot change those content/media fields. The error instructs the caller to create a new item for moderation.
   - Keeps the function SECURITY INVOKER with an empty search path.
   - Trusted service-role/Postgres execution and explicit platform-admin moderation remain permitted.

2. `20261220122742_approved_portfolio_content_guard_service_role_execution_v1`
   - Grants the trigger function EXECUTE to service_role so trusted backend operations retain the trigger path.

Existing ownership/path trigger, consent policy, public/approved/consent delivery checks, profile discoverability check, private bucket and moderation event audit remain intact.

## Live verification

- Trigger exists and covers updates to the four public content/media fields.
- Trigger function is SECURITY INVOKER with an empty search path.
- anon EXECUTE is false; authenticated and service_role EXECUTE are true.
- Live `professional_portfolio_items` count is zero, so no existing portfolio content was modified.
- No Storage objects were uploaded, replaced or deleted.
- Source-contract tests passed CI run #3549: dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. Authenticated owner/admin moderation E2E remains outstanding.
- Authenticated owner/admin moderation E2E is unavailable without isolated identities.

## Boundaries

No profile, provider, verification, booking, appointment, payment, subscription, notification or Storage object data was changed. No public content was created, no messages sent, no M-Pesa operation, cron activation, deployment, merge or branch creation occurred.

**Result:** Once a portfolio item is approved, its title, description, media kind and media path can no longer be silently replaced without a new moderation cycle.
