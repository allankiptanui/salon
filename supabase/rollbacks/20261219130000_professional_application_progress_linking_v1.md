# Rollback notes — professional application progress linking

Migration: `20261219181052_professional_application_progress_linking_v1.sql`

This migration adds a nullable profile link, a consistency trigger, and replaces the existing independent provider-account creation function so new accounts are linked to their professional application transactionally.

## Validation
- Confirm `professional_applications.professional_profile_id` exists and has a unique partial index.
- Confirm `professional_application_profile_link_guard` is enabled.
- Confirm the authenticated grant on `create_independent_provider_account(text)` remains present.
- Run `supabase/tests/professional_application_progress_linking_acceptance.sql`.
- Exercise signup -> email confirmation -> provider account creation and verify the application has the matching provider account ID.

## Rollback
Do not remove application records or audit events created after this migration. To roll back application behavior, first deploy a forward fix that stops calling the new link behavior. Restore the previous `create_independent_provider_account(text)` definition from migration `20261216220223_provider_account_ownership_foundation_v1.sql` only after confirming no application depends on the new atomic link. Drop the consistency trigger and profile link column only if no application rows have a profile link; otherwise preserve the data and use a forward-compatible repair.
