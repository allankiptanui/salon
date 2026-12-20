# Phase 2D Sequence 70 — final readiness closeout

**Repository:** `allankiptanui/salon`  
**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)  
**Disposition:** implementation and static/CI checks recorded; authenticated release acceptance remains blocked.

## Scope

Consolidates the current state after Sequence 69. This is an evidence-based closeout, not a claim that production acceptance is complete.

## Sequence 68/69 database inventory reconciliation

A fresh live catalogue query found **56 SECURITY DEFINER routines in schema `private`**. Effective EXECUTE privileges reported by PostgreSQL were:

- 5 routines executable by `anon`;
- 37 routines executable by `authenticated`;
- 0 ordinary functions in this result with service-role execution as the only general user-facing grant, with trigger/worker functions separately identified by their signatures and attachments.

The five anonymous-executable routines identified were:

- `private.get_independent_professional_booking_options(uuid)`
- `private.get_independent_professional_reputation(uuid)`
- `private.get_independent_professional_reputations(uuid[])`
- `private.search_independent_marketplace_nearby(...)`
- `private.search_independent_marketplace(...)`

These are documented public-safe discovery/booking-option/reputation surfaces. Their comments and names indicate intentionally public, privacy-filtered results. This inventory does **not** by itself establish that schema `private` is exposed through PostgREST.

The authenticated-executable routines include customer/provider booking operations and read models, provider settings operations, moderation, and authorization helpers. Their effective privilege is not proof of an authorization defect: each function body and its caller contract must be reviewed before changing grants. In particular, do not revoke broad sets of grants without verifying every app caller and trigger dependency.

The 11 non-empty-search-path private SECURITY DEFINER trigger functions reviewed in Sequence 69 are attached to database triggers, use `pg_catalog` first followed by trusted application schemas, contain no dynamic SQL, and deny direct `anon`/`authenticated` execution. No blanket search-path or grant change was justified.

## PostgREST schema exposure — unresolved

The database SQL session did not expose a readable `pgrst.db_schemas` or equivalent setting through `pg_settings`. Therefore the configured Supabase Data API exposed-schema list has **not** been independently verified.

Required evidence: inspect the project's Supabase Dashboard → API Settings → Exposed schemas (or an authoritative PostgREST configuration endpoint). Confirm that `private` is absent. Do not infer exposure or non-exposure from schema USAGE grants or function EXECUTE grants alone.

## CI evidence

The GitHub Actions CI run **#3685** completed successfully:

- high-severity dependency audit;
- type check;
- lint;
- unit tests;
- production build;
- anonymous/mock browser acceptance.

Run: https://github.com/allankiptanui/salon/actions/runs/50628638972

A separate Vercel status reported a build-rate-limit failure. This is not a failed GitHub CI build, but no deployment success is claimed.

## Acceptance gates still open

These require isolated, dedicated identities/environment and cannot be honestly completed by source inspection or by using live customer/admin accounts:

1. Authenticated platform-owner AAL2 browser acceptance.
2. Direct-RPC denial for a non-owner administrator, provider owner and unauthenticated caller.
3. Provider cross-tenant isolation, including assistant booking/contact visibility.
4. Suspended/deleted actor and RLS acceptance across provider, salon and Storage paths.
5. Concurrent booking idempotency and hold contention.
6. Concurrent payment, refund, callback replay and reconciliation tests.
7. Full end-to-end notification retry authorization acceptance without sending real customer messages.

No dedicated isolated authenticated test identities or isolated acceptance database were available during this closeout. These gates remain **NOT RUN**, not passed.

## Commercial enforcement and external operations

- Subscription enforcement remains disabled.
- Effective mode remains compatibility.
- All 22 feature records remain unclassified.
- Rollout draft remains compatibility / 0% / empty cohort.
- No subscription plan, price version, provider subscription, invoice or subscription payment was created.
- M-Pesa remains reserved and inactive.
- No production cron, external messaging provider, or notification dispatch was activated.

## Release disposition

**Not production/enforcement-ready.** The implementation and CI baseline are in place, but authenticated security acceptance, concurrency testing, and PostgREST exposed-schema confirmation are release blockers. The next safe action is to provision an isolated acceptance environment and dedicated test identities, verify the Data API schema configuration, and execute the listed tests. Do not enable subscription enforcement or deploy to production until those gates pass.

No production deployment, merge, branch creation, customer messaging, M-Pesa activation, or subscription enforcement activation is part of this closeout.
