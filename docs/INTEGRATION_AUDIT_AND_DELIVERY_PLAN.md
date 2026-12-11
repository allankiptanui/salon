# Lilland Salon — Unified Platform Integration Audit

Audit date: 2026-12-11
Integration branch: `integration/lilland-real-world-platform`
Base branch: `feature/salon-operations-workforce-redesign`
Base commit: `abde096c61798ae662978d649f452281e34b66b0`

## Guardrails

- This branch is isolated from `main`; no production merge or deployment is authorized by this audit.
- Preserve existing Supabase records and payment history. Do not drop tables, replay migrations against the shared database, or run synthetic seed data against production.
- Treat all HTML demos as interaction/design references only. Their in-browser state and role selectors are not authorization or persistence.
- Reconcile by comparing schema, migration history, APIs, role permissions, and tests; do not blindly merge divergent branches.
- Keep M-Pesa/Daraja rollout behind staging verification and sandbox acceptance.

## Repository and branch findings

- Repository: `allankiptanui/salon`; default branch: `main`.
- Branches found: `main`, `feature/salon-operations-workforce-redesign`, `fix/vercel-homepage-route`, `phase-1-foundation-hardening`, `phase-2-payment-completion`, `phase-2-payments-notifications`, `vercel/vercel-web-analytics-integrati-nerm3x`, and two pre-existing integration refs.
- The operations/workforce branch is 1,662 commits ahead and 15 commits behind `main`; histories diverged.
- The operations/workforce branch contains the Phase 1 and Phase 2 payment branch histories (241 commits ahead of `phase-2-payment-completion`; 1,564 ahead of `phase-1-foundation-hardening`; 1,538 ahead of `phase-2-payments-notifications`).
- The 15 commits unique to `main` include the homepage route fix, M-Pesa API/Daraja work, booking checkout changes, and an explicit removal of an obsolete duplicate payment schema migration. These must be reconciled against the newer operations branch before any merge.
- CI for base commit `abde096c61798ae662978d649f452281e34b66b0` reports a completed successful run.
- The inspected tree contains 122 Supabase migration files and an existing verification suite. It includes customer feed, service management, versioned policy centre, workspace preferences, accessibility preferences, and branch/workforce/payment workflows.
- Existing `supabase/seed.sql` inserts only five sample services and is not a safe or sufficient implementation of the requested full synthetic dataset.
- The checked-in settings page is an admin-only salon/business configuration centre. The app also has user profile/preferences and accessibility components; these should be made explicit as a separate personal web-app settings area.

## Demo audit — receptionist

Reference: uploaded `upload.txt`, Lilland Receptionist Portal HTML.

Covered interactions: branch switching, appointments, walk-in registration for customers/guests, shared queue, customer lookup, payment collection, receipts/printing, refund requests, cash drawer and reports.

Gaps to correct before translating the design into production UI:
- All records and actions are browser-memory simulations; no database persistence or server-side permission checks.
- Walk-in registration appends the customer and appointment before validating a real slot, stylist capability, availability, or schedule collision.
- The displayed 30% deposit is illustrative; registration does not create a verified deposit transaction.
- Deposit waivers and priority are request flags/notifications, not durable approval workflows.
- Payment collection directly increases the paid amount, including a demo M-Pesa option; production must only credit confirmed server-side payment records.
- Customer and branch scoping, duplicate submission protection, receipt numbering, cash-drawer custody and refund authorization must be enforced by APIs/database.
- The UI should retain the shared appointments/walk-in queue and restricted customer view, but replace emoji/glyph placeholders with a consistent accessible icon system.

## Demo audit — manager

Reference: uploaded `upload.txt`, Lilland Manager Portal HTML.

Covered interactions: Manager/Admin/Owner role simulation, branch scope, booking assignment/rescheduling/reactivation, workforce, clocking, breaks, leave/overtime, payment review, refunds, cash, approvals, complaints, referrals, incidents, targets, reports and audit.

Gaps to correct before translating the design into production UI:
- The role selector changes a client-side variable; it is explicitly not a security boundary. Production authority must come from the authenticated session and server-side RBAC.
- Demo records are in memory and timestamps are simulated; no durable audit or verified financial reporting exists.
- Payment decision logic can increment a booking's paid amount again when an already-confirmed payment is saved as Confirmed a second time. Production must be idempotent and ledger-based.
- The demo can mark a payment confirmed based on a manually entered note; production M-Pesa confirmation must come from verified provider callbacks/reconciliation.
- Refund approval is only a request-state simulation; production must validate original successful payment, refundable remainder, role/branch scope, limits, escalation and actual execution separately.
- Cross-branch movement, cash custody, overtime, break extensions, clock corrections and high-risk approvals need the existing database workflows and immutable audit trail.
- The fortnightly manager cash reconciliation and admin verification against branch targets remains a separate specification item, not yet approved for implementation.

## Delivery plan

1. Finish branch and commit reconciliation, including all 15 main-only commits; inspect file-level conflicts and migration identity/order.
2. Audit receptionist and manager production pages, APIs, policies, RLS/RPCs, tests and navigation against the demos and approved workflow decisions.
3. Build one consistent role-aware UI using the demos as workflow references, with responsive layouts, accessible Lucide icons, loading/empty/error states and clear permission-denied states.
4. Separate Business Settings (salon/branch operations and policies) from Web App Settings (individual workspace personalization, appearance, accessibility, navigation and notification preferences).
5. Expand the service catalogue to 100 curated, priced, duration-aware services with categories, descriptions, branch availability and image metadata.
6. Add a genuine, consent-aware customer engagement feed with editorial categories, scheduling/expiry, branch targeting, moderation and customer preference controls.
7. Add complete, versioned policy pages and acceptance/audit workflows.
8. Build an idempotent synthetic-data generator for 1,000 customers, 100 stylists, 20 receptionists, 10 managers, 2 admins, 1 owner and the 100 services. Keep generated identities clearly marked as synthetic and restrict execution to an isolated non-production database.
9. Run migrations only after reconciliation; validate RBAC, tenant/branch isolation, booking concurrency, payment lifecycle, seed idempotency, accessibility, typecheck, lint, tests and production build.
10. Deploy only after local and staging acceptance. Do not promote this branch directly to production.

## Seed-data target

- Customers: 1,000
- Stylists: 100
- Receptionists: 20
- Managers: 10
- Admins: 2
- Owner: 1
- Services: 100

Total synthetic user identities requested: 1,133. Provisioning must respect the distinction between customer records, salon memberships, staff profiles, branch assignments and Supabase Auth identities; do not create shared/default passwords.
