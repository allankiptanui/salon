# Phase B — Navigation and Information Architecture

**Target branch:** `phase-2-payment-completion`  
**Scope:** Role navigation, branch-scoped receptionist views and search usability  
**Deployment:** No manual deployment, promotion or merge

## Implemented

- Added the receptionist Calendar navigation item and a read-only calendar view.
- Calendar access checks the URL role against the authenticated session role.
- Receptionist calendar queries are restricted to the session's assigned branches; receptionist users do not receive the manager/admin appointment-read permission.
- Receptionists can filter calendar by branch, service and stylist, but do not receive appointment status mutation controls.
- Added a receptionist customer directory and customer detail view.
- Receptionist customer lookup is restricted to customers with appointment history in their assigned branches.
- Receptionist customer records expose name and phone only; email, total spend, payment value and internal notes remain hidden from receptionist views.
- Customer detail routes validate role-path/session-role consistency and preserve branch scope.
- Added universal appointment search by customer name and phone, including Kenyan local and +254 phone digit matching, while retaining full UUID and note search.
- Added receptionist dashboard shortcuts for Calendar and Customer lookup.
- Reorganised management sidebar headings into Operations, Customers, Cash desk, Workforce, Finance, Insights and Administration.
- Added tests for booking-search sanitisation, phone normalisation, filter construction and receptionist navigation.

## Security and data minimisation

Receptionist calendar and customer views use the assigned branch IDs from the server-side session. A receptionist URL cannot select another role's portal. Customer detail access requires an active salon customer association and at least one appointment in an assigned branch. Receptionist detail projections intentionally omit email, spend, price and private notes.

The calendar is read-only for receptionists. Cash collection remains available through the separately permission-checked cash workflow.

## Acceptance outstanding

- Browser-test the receptionist calendar on desktop, tablet and mobile.
- Verify branch A receptionist cannot view branch B calendar or customer details.
- Verify receptionist cannot mutate appointment status through UI or direct API calls.
- Verify customer search by name, local Kenyan phone format, +254 phone format and full booking UUID.
- Verify customer directory does not reveal email or lifetime spend to receptionists.
- Verify manager/admin navigation still displays all authorised sections and no duplicate destinations.
- Verify empty, loading, query-error and no-results states on the customer directory and calendar.

## Safety

No database schema, RLS policy, production setting, credential, deployment or branch merge was changed in Phase B.
