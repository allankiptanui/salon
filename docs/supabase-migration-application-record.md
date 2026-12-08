# Supabase migration application record

Target project: **lilland-salon** (region: eu-west-1).

The following branch migrations were applied to the connected Supabase project and recorded in its migration history:

| Migration | Recorded version |
|---|---:|
| Phase A — booking clock-out and availability | 20261208120038 |
| Phase D — workforce attendance roles | 20261208120044 |
| Phase F — customer-consented replacements | 20261208120050 |
| Phase G — verified family identity | 20261208120056 |
| Phase H — branch access and global suspension | 20261208120101 |
| Phase I — cash expense approval limits | 20261208120235 |
| Receptionist role deactivation preserves salon customer access | 20261208192549 |

Phase I required a SQL dollar-quoting correction before it could be applied. The corrected migration is committed on `feature/salon-operations-workforce-redesign`.

## Verification

- Supabase migration history confirms the Phase A–I entries and the receptionist-access correction.
- Receptionist role deactivation now demotes the person to salon-customer access, preserving their salon account. Full salon suspension remains a separate control.
- The Phase F–I database verification script completed successfully.
- Supabase table inventory shows the new replacement, family-link and cash-approval tables with RLS enabled.
- Existing cash drawer sessions and entries were preserved; no rows were deleted.
- The Supabase issue scan reports four existing warnings: leaked-password protection disabled, one appointments RLS init-plan performance warning, one authenticated-executable SECURITY DEFINER helper, and the `btree_gist` extension in the public schema. These were not silently changed as part of the migration run.

## Migration-history caveat

The remote database predates this final branch and contains a populated schema and customer/operational data. Its migration ledger does not contain every original numbered baseline filename (notably the earliest `0001`–`0014` files), while many later changes are recorded under historical names that differ from current repository filenames. Replaying every unmatched legacy SQL file would risk duplicating or conflicting with existing schema and data. Those baseline files were therefore not blindly replayed. Future work should reconcile the original baseline history against the actual schema before attempting a full ledger repair.

Vercel deployment and production release remain on hold. M-Pesa application work remains untouched.
