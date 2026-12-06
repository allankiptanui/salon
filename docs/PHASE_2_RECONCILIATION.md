# Phase 2 Database and Release Reconciliation

**Inspection date:** 2026-12-06  
**Repository branch:** `phase-2-payment-completion`  
**Production database:** Supabase project `lilland-salon` (`tqcrorcnawcdlvscztfr`)  
**Vercel project:** `salon` (`prj_rkr2v7NRA7E8etQz9zX0Tb8W2was`)

## Safety statement

The production database inspection in this report was read-only. No production DDL, DML, migration, payment, refund, or callback replay was executed.

## Live schema findings

The Vercel production project reference matches the Supabase project inspected. The live database currently contains the Phase 2 payment objects introduced by the 0012/0013 implementation:

- `public.salon_payments`
- `public.mpesa_callback_inbox`
- `appointments.payment_hold_expires_at`
- `appointments_payment_hold` and `manage_appointment_payment_hold()`
- `expire_unpaid_appointment_holds(uuid,uuid)`
- `store_mpesa_callback_for_later(text,text,jsonb)`
- `replay_pending_mpesa_callback(text,text)`
- `create_mpesa_payment_for_salon(uuid,uuid,uuid,text,integer,text)`
- `record_mpesa_stk_request(uuid,text,text)`
- `fail_mpesa_payment(uuid,text)`
- `process_mpesa_callback(text,text,integer,text,text,numeric,text,jsonb)`
- `record_salon_balance_payment(uuid,uuid,uuid,text,text,text)`
- `record_salon_payment_refund(uuid,uuid,uuid,text,text)`

The live payment constraints allow M-Pesa, cash and card providers and the states `initiating`, `pending`, `succeeded`, `failed` and `refunded`. Refund metadata columns are present.

### Privileges

The nine payment RPCs inspected are all SECURITY DEFINER, owned by the database owner, and have `search_path=public`. `service_role` can execute them; `anon` and `authenticated` cannot.

The payment ledger and callback inbox are not readable by browser roles. The callback inbox identity sequence is `public.mpesa_callback_inbox_id_seq`; service_role has USAGE, while anon and authenticated do not.

The current payment ledger contains zero rows. This confirms no existing payment records need to be migrated, but does not constitute a successful payment test.

### Migration history limitation

Neither the `supabase_migrations` schema nor `supabase_migrations.schema_migrations` exists in the inspected database. Supabase's migration listing is therefore empty. Do not infer migration execution history from the repository or from this empty list. Reconcile against actual objects.

### Current gaps relative to migration 0014

The following 0014 objects are absent from the live database:

- `salon_payments_branch_created`
- `salon_payments_refunded_at`

The live database also currently grants direct EXECUTE privileges on these trigger/event-trigger functions to browser roles:

- `public.manage_appointment_payment_hold()`
- `public.handle_new_user()`
- `public.rls_auto_enable()`

The triggers themselves are attached to `auth.users` and the DDL command-end event. Migration 0014 now revokes direct browser EXECUTE access while retaining trigger definitions.

The live deposit-creation RPC also lacks the explicit `payment_hold_expires_at` check added in migration 0014. The migration updates this function to reject expired holds and protects deposit/balance idempotency keys from cross-operation reuse.

## Vercel environment isolation finding

The Vercel project currently targets the same environment-variable entries at both **Preview** and **Production** for:

- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- All `MPESA_*` variables, including the Daraja credentials and callback token

The server-only Supabase admin client reads `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Therefore Preview deployments currently have the same configured Supabase URL and service-role key as Production. Treat preview deployments as production-connected until Preview is given a separate Supabase branch URL and branch-specific service key. Do not test payment mutations against the current Preview deployment.

The M-Pesa environment variable value itself is encrypted and was not inspected. Sandbox mode is not verified.

## Repository reconciliation

The Phase 2 branch contains `app/welcome/page.tsx`, identical to the current main branch, and does not contain the removed `app/page.tsx`. The homepage route fix is present in the Phase 2 tree. The two commits unique to main are the original rename and its merge commit; the final file tree already reflects the rename.

PR #6 remains a draft against `phase-1-foundation-hardening`, which is the Phase 2 branch's foundation baseline. It has not been merged into main or production.

## Required staging procedure

Because production has no migration tracking table, use a separate isolated Supabase staging branch. The repository contains migrations `0001_profiles.sql` through `0014_phase2_payment_hardening.sql`.

1. Create a temporary isolated staging branch; no production data should be copied.
2. Apply the full migration sequence 0001–0014 to the fresh branch in order. Do not apply migration 0012 to the existing production payment table.
3. Run `phase_1_tenant_verification.sql`, `phase_2_reconciliation_audit.sql` and `phase_2_payment_verification.sql`.
4. Configure Vercel Preview with the staging branch URL and branch-specific server key. Remove Preview from the Production Supabase URL/service-role variable entries; keep production targets unchanged.
5. Set Preview Daraja to sandbox credentials and a separate callback token.
6. Test OAuth, STK Push, callback success/failure, early callback replay, duplicate callback, payment idempotency, hold expiry, balance settlement, refunds and tenant isolation.
7. Delete the temporary staging branch after acceptance to stop its hourly compute charge.

Do not apply migration 0014 to Production until staging verification passes and an explicit production rollout is approved.

## Application and CI status

The Phase 2 branch now includes:

- Configurable deposit percentage display.
- Correct failed-payment retry handling.
- Callback payload validation and parser tests.
- Daraja STK Query client and manager/admin read-only reconciliation endpoint.
- Branch-scoped payment totals, daily receipt/refund activity and CSV export.
- CSV formula-injection tests.
- Payment idempotency and database privilege hardening in migration 0014.
- A read-only database reconciliation audit script.
- Production dependency updates and a high-severity dependency audit in CI.

The last recorded CI run for the current application head passed dependency audit, type checking, lint and unit tests; the production build was still running at the time of this report. Do not treat the Phase 2 payment flow as accepted until the build, staging database checks and Daraja sandbox end-to-end tests all pass.

Email, SMS and WhatsApp delivery remain Phase 3.
