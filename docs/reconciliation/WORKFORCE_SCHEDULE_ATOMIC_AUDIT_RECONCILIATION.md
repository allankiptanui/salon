# Workforce schedule atomicity and audit reconciliation

## Scope and migration provenance

The workforce schedule atomicity and authorization migration was applied to
the existing live Supabase project under migration version
`20261229161333`, named
`workforce_schedule_atomic_audit_authorization_locking_v1`.

The original migration SQL bytes were not recovered. The repository source
`supabase/migrations/20261229161333_workforce_schedule_atomic_audit_authorization_locking_v1.sql`
is a canonical reconstruction from the live Supabase catalog definitions.
It is recorded in the applied migration ledger under the actual live version;
it must not be represented as the original migration bytes.

The older repository-only migration
`20261229170000_workforce_schedule_atomic_audit_v1.sql` was not applied to
live Supabase and has been retired. Its weaker implementation must not be
reintroduced or applied.

No further live migration is required for this reconciliation.

## Authorization contract

- The RPC revalidates that the actor has an active, unsuspended, undeleted
  profile and active salon membership with role `admin` or `owner`.
- Create requires an active branch belonging to the same salon.
- The target must have an active, unsuspended, undeleted profile, an active
  salon membership with role `manager` or `receptionist`, and an active
  assignment to the selected branch.
- Delete locks and deletes only a schedule belonging to the supplied salon.
- The application derives the actor and salon from the verified session;
  request JSON cannot choose either identity.
- The RPC uses row locks and a stable lock order for the salon, actor profile,
  membership, branch, target profile, and target assignment.

## Atomicity, audit and retries

Schedule mutation, operation-ledger insertion and `audit_logs` insertion
occur in one database transaction. The operation ledger binds an idempotency
key to the actor, salon, action and complete payload.

Identical retries return the original schedule ID without duplicating audit
rows. Reusing a key with a different action or payload fails closed.
Existing unique and exclusion constraints remain authoritative for duplicate
and overlapping shifts.

## Acceptance

The isolated PostgreSQL fixture verifies ACLs, active actor and target
membership, branch assignment, tenant isolation, schedule creation/deletion,
audit persistence, identical retries and idempotency conflicts.

The isolated workflow applies the canonical reconstructed source to a
disposable PostgreSQL database only. It does not connect to or modify the
live Supabase project.

Application contract tests verify that both HTTP mutation paths require the
idempotency header and invoke the RPC instead of direct table writes.

## Release boundary

- Live migration version `20261229161333` is already applied.
- The repository source is reconstructed from the live catalog and its
  provenance is explicitly documented.
- No further live Supabase migration or database write is part of this
  reconciliation.
- No production or preview deployment is authorized by this change.
- M-Pesa remains disabled.
