# Six-Role Portal Demo Reconciliation

**Reviewed source:** `feature/six-role-portal-demos` at `97431c485e68cb2b95a0c672bbbf5854cb1cce92`.  
**Comparison:** `feature/six-role-demo-prototypes`, `feature/six-role-portal-prototypes` and `integration/lilland-real-world-platform` share a different source snapshot and do not contain the same `public/role-demos/` page set.  
**Destination:** `integration/full-reconciliation`  
**Review type:** static asset and documentation inspection.

## Executive assessment

The six-role prototype is a useful UX reference, but it is not an authenticated portal implementation and does not satisfy the full demo acceptance target. It contains 12 static HTML screens (two per role), browser-only simulated interactions, illustrative sample records and a local theme preference. It should remain a separate design/acceptance artifact and must not be merged as production authorization or workflow code.

## What exists

The prototype branch contains:
- Admin: business overview; access and governance.
- Owner: portfolio; policies and approvals.
- Manager: branch operations; team and performance.
- Receptionist: arrivals; walk-ins and checkout.
- Staff: my day; performance.
- Customer: booking; appointments.
- Shared static CSS, JavaScript and SVG icon sprite.
- Light, dark and high-contrast themes; theme choice is stored in browser local storage.
- Responsive navigation, search, client-side form validation, toast feedback and simulated status changes.
- An explicit prototype-only banner and a note that the Owner workspace is a design concept, not a new production auth role.

## Gap against the requested demo target

The agreed target is three realistic demo variants per role, with light/dark/system presentation and role-appropriate data/settings. The inspected source currently has only two screens per role and three display modes of light/dark/high contrast—not three role demo variants and not light/dark/system. The assets include an SVG icon set but no realistic staff/customer/business photography. The screens use illustrative fixed data rather than the requested seeded demo accounts and live role-specific data.

The existing 12 pages are therefore not a substitute for the requested role acceptance environment. They can be retained as screen-layout references while the authenticated role demos are built against the actual application.

## Findings

### P1 — Do not treat prototype role labels as production authorization roles

The prototype describes six workspaces, including a distinct Owner workspace. Its own documentation says the production session model maps Salon owner membership through the Admin role. Separately, the platform security architecture now has a Lilland platform-owner principal and explicit platform capabilities.

These are different authorities:
- Salon owner/admin authority is scoped to the Salon business and its branches.
- Lilland platform-owner authority is cross-platform and must use the platform-owner principal, AAL2 and explicit platform capability controls.
- Marketplace moderator is a platform capability, not a Salon membership role.

**Required correction:** label the prototype's Owner workspace as Salon Owner (or Salon Business Owner) where that is the intended concept. Keep the Lilland Platform Owner workspace separate. Do not expose platform-wide controls through the Salon Admin/Owner role.

### P1 — Demo actions are browser simulations and cannot prove transactional workflows

`public/role-demos/assets/demo.js` handles actions by changing local DOM status labels, showing toast messages, filtering table rows and storing the selected theme in local storage. Form submissions are prevented and return a demo-only toast. No Supabase, API, payment, notification or messaging requests are made.

This is appropriately disclosed by the prototype banner, but these interactions do not test:
- authentication and session expiry;
- tenant and branch isolation;
- SQL authorization and RLS;
- concurrency, idempotency or transaction rollback;
- durable audit records;
- booking availability and full service duration;
- payment reconciliation, refunds or cash drawer controls;
- real notification delivery.

**Required correction:** use the HTML pages as design references only. Build demo journeys through actual application routes and test APIs/RPCs with seeded demo identities. Keep simulated actions clearly labelled if retained for visual review.

### P2 — Prototype acceptance tests do not cover the static role pages

`tests/portal.test.ts` covers Nairobi date helpers, cancellation rules, Kenyan phone normalization and profile/read schema validation. It does not load the 12 HTML pages, assert navigation destinations, exercise the theme cycle, test responsive layouts or verify that demo controls remain simulation-only.

**Required correction:** add browser acceptance for every role screen, navigation links, theme modes, forms, keyboard focus, responsive breakpoints and no-live-write guarantees. Keep separate integration tests for the real role-based workflows.

### P2 — Theme semantics differ from the requested modes

The theme switch cycles `light`, `dark` and `contrast` and persists the selection in `localStorage`. There is no `system` mode that follows `prefers-color-scheme`, and no separate user setting for system-following behavior.

**Required correction:** implement explicit Light / Dark / System modes in the authenticated application. High contrast can remain an accessibility option, but should not replace System mode.

### P2 — Prototype sample data and visual assets are incomplete for realistic role acceptance

The static pages use hard-coded sample metrics, names, branch labels, appointment/payment statuses and initial-based avatars. The shared assets contain CSS, JavaScript and SVG icons but no realistic profile, stylist, service or salon imagery. Sample data is not linked to the agreed demo account matrix.

**Required correction:** provide isolated, clearly labelled demo fixtures for each role and variant, with realistic but synthetic photos, branch/service settings, appointments and inventory/operations records. Do not copy sample financial totals into production analytics.

## Reconciliation disposition

- Retain the 12 HTML screens as design references; do not port their simulated actions into production.
- Do not add a global Salon `owner` role to match the prototype.
- Separate Salon Business Owner from Lilland Platform Owner in naming, navigation and authorization.
- Build the agreed three variants per role through the real authenticated application, backed by isolated demo data.
- Implement Light / Dark / System preferences; optionally retain high contrast as an accessibility mode.
- Add browser acceptance for the actual customer, receptionist, staff, manager, admin and platform-owner journeys.
- Use realistic synthetic imagery and settings; keep all sample data explicitly non-production.

## Verification boundary

This review inspected source files and documentation only. No browser session, responsive test, theme test, seeded account, Supabase operation, API action, build, automated test or deployment was executed. No functional code or live data was changed.
