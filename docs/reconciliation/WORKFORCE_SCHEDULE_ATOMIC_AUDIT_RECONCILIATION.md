# Workforce schedule atomicity and audit reconciliation

## Scope

This change replaces direct service-role table writes in `/api/v1/salon/workforce-schedules` with `public.manage_workforce_schedule_for_salon`. It is forward-only and repository-only; it does not apply any migration to the live Supabase project.

## Authorization contract

- The RPC revalidates that the actor has an active, unsuspended, undeleted salon membership with role `admin` or `owner`.
- Create requires an active branch belonging to the same salon.
- The target must have an active salon membership with role `manager` or `receptionist`, plus an active assignment to the selected branch.
- Delete locks and deletes only a schedule belonging to the supplied salon.
- The application derives the actor and salon from the verified session; request JSON cannot choose either identity.

## Atomicity, audit and retries

Schedule mutation, operation-ledger insertion and `audit_logs` insertion occur in one database transaction. The operation ledger binds an idempotency key to the actor, salon, action and complete payload. Identical retries return the original schedule ID without duplicating audit rows; reusing a key with a different payload fails closed. Existing unique and exclusion constraints remain authoritative for duplicate/overlapping shifts.

## Acceptance

The isolated PostgreSQL fixture verifies ACLs, active actor and target membership, branch assignment, tenant isolation, schedule creation/deletion, audit persistence, identical retries and idempotency conflicts. Application contract tests verify that both HTTP mutation paths require the idempotency header and invoke the RPC instead of direct table writes.

## Release boundary

- Migration `20261229170000_workforce_schedule_atomic_audit_v1.sql` is staged only.
- No live Supabase migration or database write has been performed.
- No production or preview deployment is part of this change.
- M-Pesa remains disabled.
