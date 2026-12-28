# Platform and Marketplace structural acceptance

Snapshot: 2026-12-28
Target database: existing `lilland-salon` project (`tqcrorcnawcdlvscztfr`).

The following structural SQL acceptance scripts were recovered from the security-remediation branch, inspected for read-only behavior, and executed against the existing database. All four completed without exceptions. They use catalog/function/privilege inspection and do not create fixtures or modify application data.

| Script | Result | Coverage |
|---|---|---|
| `subscription_owner_catalogue_authority_acceptance.sql` | PASS | Platform-owner MFA gates, catalogue RPC ACLs, direct-write guards and audit-trigger presence |
| `platform_global_suspension_acceptance.sql` | PASS | Global suspension owner/MFA authorization, row locking, audit call and separation from Salon bookings/staff |
| `professional_application_submission_review_acceptance.sql` | PASS | Application submission/review RPC existence, SECURITY DEFINER status, grants, owner membership and moderator capability requirements |
| `independent_marketplace_ranking_acceptance.sql` | PASS | Public-only location inputs and exclusion of private mobile origins from proximity ranking |

These are structural acceptance checks, not substitutes for authenticated end-to-end behavior tests. In particular, trial-to-Free conversion, provider onboarding writes and other fixture-dependent workflows must run only against a disposable Supabase environment. Do not run rollback-only tests that create temporary rows against the live database merely because they end with `ROLLBACK`.

No live fixtures were inserted and no migration was applied during this acceptance pass.
