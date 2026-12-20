# Phase 2D Sequence 69 — non-empty-search-path private trigger-function review

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Scope

Reviewed all 11 SECURITY DEFINER functions in the private schema that have a non-empty configured search path, following the Sequence 68 inventory.

## Results

All 11 are trigger functions and each is attached to one or more live triggers. All configured search paths begin with `pg_catalog` and then include only trusted application schemas (`public`, `private`, `auth` or `storage`). No dynamic SQL execution was found in any of the 11 definitions.

| Function | Trigger attachments | anon/authenticated EXECUTE |
|---|---:|---|
| `private.enqueue_independent_booking_notifications()` | 1 | denied |
| `private.guard_independent_payment_intent()` | 1 | denied |
| `private.guard_independent_payment_refund()` | 1 | denied |
| `private.guard_independent_payment_transaction()` | 1 | denied |
| `private.guard_independent_payment_webhook_inbox()` | 1 | denied |
| `private.guard_independent_professional_record()` | 7 | denied |
| `private.guard_independent_provider_settlement()` | 1 | denied |
| `private.guard_verification_document_parent()` | 1 | denied |
| `private.log_independent_payment_ledger_event()` | 4 | denied |
| `private.log_professional_moderation_transition()` | 3 | denied |
| `private.sync_independent_payment_intent_status()` | 1 | denied |

Two trigger functions have service_role EXECUTE grants, but their return type is `trigger` and they are attached as trigger routines; they cannot be invoked as ordinary RPC functions. No change was justified.

## Disposition

- No search-path change or grant change was made.
- Existing payment, refund, settlement, webhook, notification outbox, provider record and moderation trigger behavior remains unchanged.
- The independent refund parent-row lock from Sequence 61 and verification helper ACL hardening from Sequence 66 remain in place.

## Remaining limitations

- This verifies the 11 non-empty-path private SECURITY DEFINER functions only; it does not prove all downstream external worker behavior.
- PostgREST exposed-schema configuration still needs confirmation.
- Authenticated role and concurrent payment/refund acceptance remain outstanding.

**Result:** The remaining non-empty-search-path private SECURITY DEFINER routines are controlled trigger functions with no dynamic SQL and no anon/authenticated direct execution. No remediation was required. CI runs #3679 and #3680 are in progress.
