# Phase 2D Sequence 46 — residual onboarding, manager-request and M-Pesa callback review

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Scope reviewed

Reviewed the remaining route-linked routines identified by the canonical route/RPC comparison:

- `create_independent_provider_account`
- `create_professional_application`
- `manage_staff_for_salon`
- `setting_int_for_salon`
- `store_mpesa_callback_for_later`
- `update_manager_request_for_salon`

Also reviewed the newly introduced `store_mpesa_callback_for_later_v2` and the live `can_read_salon_branch` helper used by the appointments SELECT policy.

## Finding — callback inbox payload overwrite

The prior `store_mpesa_callback_for_later` used `ON CONFLICT ... DO UPDATE SET payload=excluded.payload` while the inbox row was unprocessed. A second callback with the same checkout/merchant request identifiers but different JSON could replace the original callback before replay. This violated first-write idempotency for a financial callback inbox.

### Remediation applied

Applied `mpesa_callback_inbox_payload_integrity_v1`:

- Added `store_mpesa_callback_for_later_v2(text,text,jsonb)`, returning a boolean.
- It inserts with `ON CONFLICT DO NOTHING`, locks the existing inbox row `FOR UPDATE`, and compares the stored JSONB payload with the incoming payload.
- Exact duplicate payload returns `true`; a mismatch preserves the first payload, records `duplicate_callback_payload_mismatch` in `last_error` while unprocessed, and returns `false`.
- The legacy void RPC now delegates to v2, so any legacy caller also preserves the first payload.
- Both functions are SECURITY DEFINER with empty `search_path`; EXECUTE is revoked from PUBLIC/anon/authenticated and granted only to service_role.
- The callback route now calls v2 and invokes pending replay only when the stored payload was identical/accepted. A mismatched duplicate is logged and acknowledged without replaying the conflicting payload.

### Live behavioral probe

Executed a synthetic callback test inside a rolled-back database subtransaction:

- First payload returned true.
- Same identifiers with a changed amount returned false.
- The original JSON payload remained unchanged.
- `last_error` became `duplicate_callback_payload_mismatch`.
- The synthetic inbox row count was zero after rollback.

No production callback or payment was modified.

## Other reviewed controls

- **Independent provider account creation:** authenticated caller is derived from `auth.uid()`; active profile is required; application row is locked; provider account and owner membership are created transactionally; existing application linkage cannot be silently replaced.
- **Professional application creation:** service-role-only writer validates the referenced auth user and application inputs, then creates the application and initial event/sections transactionally. The route remains responsible for verified onboarding/session context.
- **Staff management:** service-role-only writer checks manager/admin membership and branch assignment before staff/profile/membership writes; API caller retains session/role checks.
- **Salon setting helper:** `setting_int_for_salon` is read-only and returns bounded configuration values; no write surface.
- **Manager request update:** locks the request, checks active owner/admin authority, optimistic `updated_at`, allowed status, incident-resolution fields and assignee membership; writes audit/notification transactionally.
- **Appointments SELECT RLS migration:** a separate applied migration `appointments_read_rls_active_profile_guard_v1` was found in the branch/live migration history. It adds SECURITY DEFINER `can_read_salon_branch` with empty `search_path` and an appointments SELECT policy requiring an active, non-suspended, non-deleted profile plus customer/staff/owner/admin/assigned-branch scope. It was not created or modified by Sequence 46; its live policy and function grants were inspected and retained.

## Live verification

- Both callback inbox RPCs remain service-role-only.
- Both have empty `search_path`; anon/authenticated EXECUTE are false and service_role EXECUTE is true.
- Invalid-input smoke checks compile and reject correctly.
- The rolled-back payload mismatch probe passed and left zero test rows.
- M-Pesa initiation remains disabled (`MPESA_ENABLED = false`). No STK request, Daraja call, callback replay, payment, refund or notification was initiated.

## Acceptance limits

- CI run #3490 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.
- No real Daraja callback payload was replayed; authenticated callback-secret integration tests remain outstanding.
- No deployment, merge, cron activation or subscription enforcement occurred.
- Full direct table/trigger/worker/Storage review and authenticated owner/provider acceptance remain open.

**Result:** The M-Pesa callback inbox is now first-payload-wins and mismatched duplicates cannot overwrite or trigger replay of conflicting payment details. The rolled-back behavioral probe and CI passed. M-Pesa remains disabled.
