# Phase 2 Database and Release Reconciliation

**Inspection date:** 2026-12-06  
**Repository branch:** `phase-2-payment-completion`  
**Shared Supabase project:** `lilland-salon` (`tqcrorcnawcdlvscztfr`)  
**Vercel project:** `salon` (`prj_rkr2v7NRA7E8etQz9zX0Tb8W2was`)

## Execution environment and data-safety decision

The owner elected to use the existing Supabase Free-tier project as the temporary Phase 2 development and acceptance database rather than create a separate Supabase branch. This is a shared environment containing existing salon records. All database changes must remain forward-only and non-destructive. Do not reset the project, drop/recreate application tables, truncate data, or run broad cleanup scripts.

Before applying migration 0014, the existing record counts were:

| Table | Rows |
|---|---:|
| profiles | 6 |
| salon_memberships | 3 |
| salon_services | 5 |
| staff_profiles | 2 |
| staff_services | 10 |
| appointments | 7 |
| notifications | 21 |
| audit_logs | 42 |
| salon_payments | 0 |
| mpesa_callback_inbox | 0 |

These counts are a pre-migration snapshot, not a guarantee that counts remain unchanged as the app is used. The payment ledger and callback inbox were empty at inspection time.

## Live database reconciliation

The live database already contained the Phase 2 payment objects introduced by migrations 0012/0013:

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

The live payment constraints allow M-Pesa, cash and card providers and the states `initiating`, `pending`, `succeeded`, `failed` and `refunded`.

### Migration 0014 applied

The repository's `supabase/migrations/0014_phase2_payment_hardening.sql` was applied to the existing project on 2026-12-06 after reviewing its SQL. It is wrapped in a transaction and does not drop, truncate, or recreate application tables. It:

- Adds `salon_payments_branch_created` and `salon_payments_refunded_at` indexes if absent.
- Reinforces RLS and grants for the payment ledger and callback inbox.
- Restricts the callback inbox identity sequence to the server role.
- Updates deposit creation to reject expired payment holds and enforce deposit idempotency boundaries.
- Prevents reusing balance-payment idempotency keys across payment methods or against M-Pesa deposit records.
- Revokes direct browser-role EXECUTE on internal trigger/event-trigger helper functions while preserving trigger definitions.
- Reloads the PostgREST schema cache.

The Phase 2 payment verification script `supabase/verification/phase_2_payment_verification.sql` was then executed against the same project. It completed without raising any failed assertions. The assertions cover required payment objects, hold trigger, RLS, table and sequence privileges, reporting indexes, browser-role restrictions, server-role RPC access, SECURITY DEFINER configuration, controlled search_path and provider constraints.

No existing payment or callback records were present before the migration. No customer payment, refund, or callback replay was executed as part of this schema change.

### Migration history limitation

Neither the `supabase_migrations` schema nor `supabase_migrations.schema_migrations` exists in the inspected database. Migration execution history cannot be reconstructed from a Supabase migration list. Reconcile against the actual schema and do not blindly replay older migrations 0012/0013 against the populated project.

## Supabase advisor findings

The post-migration advisor scan returned no health findings. Remaining advisories:

- Security INFO: six RLS-enabled tables have no policies, including the payment ledger and callback inbox. These tables are intentionally server-only and inaccessible to browser roles; retain the grants/RLS verification as the control.
- Security WARN: `btree_gist` extension is installed in `public`; evaluate moving it to a dedicated extensions schema in a separately reviewed change.
- Security WARN: Supabase Auth leaked-password protection is disabled; enable it in Auth password security settings.
- Performance INFO/WARN: 16 foreign-key indexes are missing and 11 RLS policies re-evaluate auth/session functions per row. These are performance improvements, not Phase 2 payment acceptance failures. Review index additions and policy rewrites separately, with query-plan and regression checks.
- Unused-index notices are not grounds for automatic index removal; the project is small and workload may not yet exercise all access paths.

## Phase 2 Preview sandbox configuration (2026-12-06)

Branch-scoped Preview variables have now been created for `phase-2-payment-completion`:

- `MPESA_ENVIRONMENT=sandbox`
- A dedicated high-entropy `MPESA_CALLBACK_TOKEN` (secret value is not recorded in this document)
- `NEXT_PUBLIC_SITE_URL=https://salon-git-phase-2-payment-completion-lilland.vercel.app`
- `MPESA_DEPOSIT_PERCENT=30`
- `MPESA_TRANSACTION_TYPE=CustomerPayBillOnline`

These variables target Preview deployments for the Phase 2 branch only. Production variables were not modified. The existing Preview/Production shared Supabase service-role configuration remains in place because the owner chose to use the same free-tier database; consequently, all Preview database operations affect the shared project.

**Do not initiate STK requests yet.** Branch-specific sandbox values are still required for `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE` and `MPESA_PASSKEY`. Do not fall back to the currently shared Preview/Production values. Enter the four Daraja sandbox values as sensitive Vercel environment variables targeted only to Preview and the `phase-2-payment-completion` Git branch. After they are saved, create a fresh Preview deployment so it receives the updated environment. No Daraja secrets or callback token values belong in Git or chat.

## Vercel Preview environment warning

The Vercel project was previously inspected and Preview and Production were both targeted by the same environment-variable entries for the Supabase URL, service-role key and M-Pesa settings. The Preview deployment is therefore configured to use the same Supabase project with privileged server credentials. The owner has elected to use this existing database temporarily, but Preview should still be treated as capable of changing shared application data.

Do not run destructive tests, fabricated callback payloads against production callback URLs, real M-Pesa transactions, or automated payment mutation tests without a controlled test account and explicit confirmation. Daraja sandbox mode and credentials have not been verified from the encrypted Vercel values.

## Repository, CI and deployment

- Phase 2 branch: `phase-2-payment-completion`.
- PR #6 remains open and draft; it targets `phase-1-foundation-hardening`, not `main`. It has not been merged.
- Latest recorded branch head: `3d5bc7191a245d49ac6699eaf0b69f2531cc6580`.
- GitHub Actions workflow run `47661058890` for that head completed successfully.
- Vercel deployment for that head, `dpl_3VJYcrsiQ8kPgtqeFxLVyBzcS8ZP`, is READY.
- The working booking flow and homepage routing fix are retained in the Phase 2 branch.

Do not merge PR #6 or promote the Preview deployment to Production until the PR base is reconciled with current `main`, the full diff is reviewed, and the owner explicitly approves release.

## Phase 2 acceptance still outstanding

The database schema and security-grant verification pass, and CI/deployment are green. However, a green build and schema assertions do not prove Safaricom transaction acceptance. The following runtime tests remain outstanding:

1. Confirm Daraja environment is sandbox and credentials are valid; obtain OAuth token.
2. Execute an STK Push using a dedicated test phone/account.
3. Verify successful and failed callback handling, early callback inbox replay, and duplicate callback idempotency.
4. Verify payment hold expiry, retry behaviour, and prevention of double payment.
5. Verify balance settlement for cash, card and M-Pesa receipt flows.
6. Verify refund recording and reconciliation. The current refund RPC records an externally completed refund; it does not itself initiate a Safaricom reversal.
7. Verify tenant isolation and concurrency under the actual API paths.
8. Run an end-to-end booking-to-payment journey against a dedicated test appointment, then verify no test artefacts remain.

Until those tests are completed, report Phase 2 as **schema and CI verified; payment runtime acceptance pending**, not fully payment-certified.

Email, SMS and WhatsApp delivery remain Phase 3 and are not blockers for Phase 2.
