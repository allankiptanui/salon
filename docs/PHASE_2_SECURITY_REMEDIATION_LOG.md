# Phase 2 Security Remediation Log

**Branch:** `phase-2-payment-completion`  
**Supabase project:** Existing project `tqcrorcnawcdlvscztfr`  
**Deployment:** No deployment or promotion performed  
**M-Pesa:** Not accessed

## 2026-12-07 — RLS init-plan performance remediation

### Finding
Supabase reported 11 `auth_rls_initplan` performance warnings across these policies:

- `appointments` — read appointments in own salon relationship
- `notifications` — read own notifications in active salon
- `profiles` — read own profile
- `salon_branches` — read branches in my salons
- `salon_customers` — read own salon customer links
- `salon_memberships` — read own salon memberships
- `salon_services` — active salon relationships read services
- `salons` — read salons I belong to
- `staff_hours` — salon relationship reads staff hours
- `staff_profiles` — salon relationship reads staff profiles
- `staff_services` — salon relationship reads staff services

### Change
Added migration `20261207042818_optimize_auth_rls_initplans` to wrap request-scoped `auth.uid()` calls in scalar subqueries, preserving the existing policy predicates and relationship checks.

Source migration committed on `phase-2-payment-completion`:
`supabase/migrations/20261207200000_optimize_auth_rls_initplans.sql`

### Verification
- Supabase migration application returned success.
- Re-read the effective policy definitions; all targeted auth helper calls now appear as scalar subqueries.
- Re-ran Supabase performance issues check: **zero issues returned**.
- No application table rows were changed by this policy-only migration.
- RLS remains enabled; policy access logic was preserved rather than broadened.

### Remaining security gates
- Leaked-password protection is still reported disabled. This requires an Auth configuration change and signup/reset UX verification.
- `btree_gist` remains installed in `public`. Dependency and exclusion-constraint analysis is required before moving it.
- Complete table-by-table RLS policy intent and direct API authorization testing.
- Run unit tests and authenticated cross-branch HTTP tests for the appointment branch-scope regression.
- Confirm CI/build execution; no GitHub Actions push run was recorded for the previously checked commit, and Vercel build quota had blocked preview verification.

## Guardrails retained

- All source work remains on `phase-2-payment-completion`.
- No changes to `main`.
- No production deployment, promotion, or merge.
- No M-Pesa sandbox or production integration work.
- Existing business records were preserved.
