# Wrong-item return hardening note — 2026-12-28

A follow-up forward-only migration, `20261228009100_inventory_wrong_item_return_independence_hardening_v1.sql`, closes two fail-closed gaps in the initial return workflow:

- A null review decision is rejected explicitly; it cannot fall through into the approval path.
- The return receipt confirmer must be a different authenticated actor from both the original return requester and the owner/admin dispatcher/reviewer.

The matching structural acceptance file is `supabase/tests/inventory_wrong_item_return_independence_acceptance.sql`.

This note and migration are source-only. No PostgreSQL parse/execution, tests, live DB writes, browser acceptance or deployment have occurred. The live `lilland-salon` database is unchanged.
