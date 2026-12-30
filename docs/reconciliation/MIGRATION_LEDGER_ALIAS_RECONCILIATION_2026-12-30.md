# Migration ledger alias reconciliation — 2026-12-30

**Target:** existing Supabase project `lilland-salon` (`tqcrorcnawcdlvscztfr`)  
**Source:** `integration/full-reconciliation`  
**Inspection:** read-only live migration ledger and catalog queries; no database writes.

## Result

The live Supabase migration ledger contains **274 records**. The canonical repository contains **282 SQL migration files**. The source manifest previously listed 269 applied files and 13 staged files, but five source migrations had already been applied to the live project under execution-generated ledger versions. They were incorrectly left in `forward-migrations.txt`.

The five ledger aliases are:

| Live ledger version | Live ledger name / source file |
|---|---|
| `20261228231737` | `20261229100000_workforce_attendance_branch_and_self_review_guards_v1` |
| `20261228231742` | `20261229110000_workforce_tip_atomic_writers_v1` |
| `20261228231747` | `20261229120000_workforce_commission_approval_atomic_v1` |
| `20261228231752` | `20261229130000_workforce_commission_adjustment_decisions_atomic_v1` |
| `20261228231756` | `20261229140000_salon_notification_outbox_reliability_v1` |

Read-only catalog checks confirmed the expected workforce attendance, tip, commission approval/decision, and notification outbox tables/columns/RPCs are present. The key mutation RPCs inspected are SECURITY DEFINER and are executable by `service_role`, not by `authenticated`.

## Corrected source classification

- **274 applied source files** are now represented in `supabase-migration-ledger.csv`, including the five rows whose live ledger versions differ from the source filename timestamps.
- **8 staged forward migrations** remain in `forward-migrations.txt`: the six earlier professional-signup/rate-limit/booking-policy candidates and the two newer Resend callback / guest claim lookup candidates.
- The manifest verifier now tracks live ledger versions separately from source filename versions, preventing a ledger alias from being mistaken for a new migration.
- The verifier still hashes the exact repository source file and requires every active migration file to be classified exactly once.

## Important limitation

Supabase's migration ledger stores version and name metadata, not the SQL file hash. The alias match plus catalog checks provide strong evidence that these five named migrations were applied, but cannot independently prove that the live SQL bytes are identical to the current repository files. The Git blob hashes in the manifest protect repository source integrity; they are not hashes read from the database.

## Safety

- No migration was applied or replayed.
- No migration ledger row was inserted, updated, or deleted.
- No application data, grants, policies, or database objects were changed.
- The eight remaining forward migrations remain staged and require their own compatibility review, isolated acceptance, and separate approval before any live application.
