# Phase 2D Sequence 57 — public reputation read search-path hardening

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** existing Lilland Salon (`tqcrorcnawcdlvscztfr`)  
**Migration applied:** `20261220123803_public_marketplace_reputation_read_empty_search_path_v1`

## Finding

The two remaining anon-executable private marketplace reputation read functions were SECURITY DEFINER with a search path containing `public`, `auth` and `private`. Their bodies already used schema-qualified application objects and a schema-qualified nested function call, so the wider path was not needed.

## Remediation

Applied a narrow configuration-only migration:

- `private.get_independent_professional_reputation(uuid)`
- `private.get_independent_professional_reputations(uuid[])`

Both now use an empty search path. Function bodies, signatures, SECURITY DEFINER status and existing anon/authenticated EXECUTE grants are unchanged.

## Live verification

- Catalog confirms both functions remain SECURITY DEFINER with `search_path=""`.
- anon and authenticated EXECUTE remain true as intended for public reputation display.
- All application tables and nested function references remain schema-qualified.
- A transaction-scoped probe under the anon database role called the batch reputation function with an empty UUID array and returned zero rows; transaction rolled back.
- No review, customer, provider or booking data was changed.
- Source-contract tests passed CI run #3594: dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.

## Boundaries

No review visibility, moderation, customer identity, provider profile, booking, payment, subscription or notification records were changed. No grants were broadened or revoked. No M-Pesa, cron, deployment, merge or branch creation occurred.

**Result:** The public reputation read surface retains its intentional access while no longer depending on a broad SECURITY DEFINER search path.
