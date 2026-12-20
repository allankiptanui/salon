# Phase 2D Sequence 52 — salon staff writer active-actor guard

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** existing Lilland Salon (`tqcrorcnawcdlvscztfr`)  
**Migration applied:** `20261220122238_salon_staff_management_active_actor_guard_v1`

## Finding

The remaining helper/RPC body pass reviewed 13 exact signatures covering legacy platform-admin role/suspension writers, salon staff management, settings helpers, salon membership and cash-branch predicates, and provider-account access/billing predicates.

Most were either inaccessible to anon/authenticated (legacy actor-parameter routines), service-role-only read helpers, or authenticated helpers deriving the actor from `auth.uid()` and checking active profiles. The provider-account access helpers consistently require active memberships and non-suspended/non-deleted profiles. The salon cash helper also checks active profiles and branch scope.

One actionable gap remained: `public.manage_staff_for_salon(uuid,uuid,uuid,boolean,uuid[],jsonb)` was service-role-only and validated an active salon membership/role and manager branch assignment, but did not independently reject a suspended/deleted profile for the supplied `p_actor`. The route caller uses `guard('staff:manage')` and `getSession()`, both of which validate the active profile, but the database writer should preserve this actor invariant independently.

## Remediation

Applied migration `salon_staff_management_active_actor_guard_v1` (version `20261220122238`).

- Locks the actor's `public.profiles` row `FOR SHARE`.
- Requires `suspended_at IS NULL` and `deleted_at IS NULL` before checking salon membership.
- Preserves owner/admin/manager role validation, manager branch assignment, staff row lock, service-to-branch validation, weekly-hours validation, staff/service/hour writes and audit insert.
- Keeps the function SECURITY DEFINER with an empty search path and fully qualified relations.
- Preserves existing service-role-only execution grants; anon/authenticated remain unable to call it directly.

## Verification

- Live catalog confirms the exact signature, SECURITY DEFINER, empty search path, anon=false, authenticated=false and service_role=true.
- A transaction-scoped service-role probe using a nonexistent actor is rejected by the first active-profile check; the transaction is rolled back.
- No staff profile, service assignment, schedule or audit record was changed by the probe.
- Source-contract regression tests passed CI run #3539: dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. Authenticated suspended-admin E2E remains unavailable without isolated identities.
- Authenticated suspended-admin E2E remains unavailable without an isolated identity.

## Boundaries

No workforce schedule, payroll, appointment, payment, provider, subscription, notification or M-Pesa record was changed. No production deployment, merge, external messaging or cron activation occurred.

**Result:** The salon staff management writer now independently rejects suspended/deleted actors while retaining existing branch and staff-operation rules.

## Residual helper/RPC body review completed in this sequence

The remaining estimated 13 exact signatures from the earlier targeted inventory were read in full and classified:

| Signature | Observed boundary |
|---|---|
| `admin_set_role(uuid,uuid,text)` | No EXECUTE for anon, authenticated or service_role; legacy actor-parameter writer not directly callable by current API roles |
| `admin_set_suspended(uuid,uuid,boolean)` | No EXECUTE for anon, authenticated or service_role; legacy actor-parameter writer not directly callable by current API roles |
| `manage_staff(uuid,uuid,boolean,uuid[],jsonb)` | No EXECUTE for anon, authenticated or service_role; legacy unscoped writer not directly callable by current API roles |
| `manage_staff_for_salon(uuid,uuid,uuid,boolean,uuid[],jsonb)` | Service-role-only; route guard/getSession validate actor; this sequence adds independent DB profile validation |
| `save_settings(uuid,jsonb)` | No EXECUTE for anon, authenticated or service_role |
| `setting_int(text,integer)` | No EXECUTE for anon, authenticated or service_role; internal settings helper |
| `setting_int_for_salon(uuid,text,integer)` | Service-role-only, salon-scoped read helper |
| `has_salon_membership(uuid,uuid,text[])` | Service-role-only; checks active membership and active profile |
| `cash_actor_can_access_branch(uuid,uuid,uuid,text[])` | Service-role-only; checks active profile, membership role and branch assignment |
| `provider_account_can_manage_billing(uuid)` | Authenticated/service-role; derives actor from auth.uid and requires active owner/admin membership |
| `provider_account_has_access(uuid)` | Authenticated/service-role; delegates to active salon/provider membership predicates |
| `provider_account_is_member(uuid)` | Authenticated/service-role; derives auth.uid and checks active profile/membership |
| `provider_account_is_salon_member(uuid)` | Authenticated/service-role; derives auth.uid and checks active profile/membership |

No broad grant changes were made. The three public marketplace read SECURITY DEFINER functions surfaced by the advisor are outside this 13-signature residual set and remain queued for separate privacy/body review. The original targeted body inventory is now 91 signatures reviewed (78 previously documented plus these 13); this does not mean every SECURITY DEFINER trigger/helper in the database has been exhaustively reviewed.
