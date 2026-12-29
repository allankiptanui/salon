# Inventory read-only application port — 29 December 2026

## Scope

This change introduces the first application-facing Inventory experience against the canonical 17-table schema. It is intentionally read-only:

- server-rendered inventory catalogue and variant list;
- branch-scoped usable-stock totals;
- base-unit, reorder threshold, tracking mode and packaging visibility;
- category and active-location context;
- branch filter, product-name search and pagination;
- a GET endpoint for the same read model.

No product, variant, packaging, barcode, location, batch, balance, movement, quality-event, costing or authorization-policy writes are introduced. No stock mutation controls are exposed.

## Live contract verification

Read-only catalog inspection of the existing `lilland-salon` project confirmed:

- all 17 operational inventory tables exist;
- the authorization-policy table exists;
- `inventory_usable_stock_v1` exists;
- the current public inventory function catalogue includes the inventory authorization and operational RPCs;
- `has_inventory_capability_v1` is executable by `authenticated`, not by `anon`;
- direct inventory table/view grants are restricted to the database owner and `service_role`; browser roles do not receive direct table reads;
- `view_catalogue` and `view_stock` policies currently include owner, admin, manager, receptionist and staff; the database function independently requires an active membership and branch assignment for non-owner/admin members.

The source was built against the live catalog column contracts, not the old product-level eight-table migration.

## Authorization and data flow

1. Resolve the user and active salon context through the existing verified `getSession()` path.
2. Restrict the requested branch to the session's server-resolved branch IDs.
3. Call `has_inventory_capability_v1` for both `view_catalogue` and `view_stock` through the cookie-authenticated Supabase server client. This ensures `auth.uid()` is the caller, not the service-role identity.
4. Only after both checks pass, use the server-only service-role client to issue tenant- and branch-filtered SELECTs.
5. Read stock quantities only from `inventory_usable_stock_v1`; no cost, price-history, audit-event or raw movement data is returned.
6. Never accept a browser-supplied salon ID, user ID, role or branch assignment as authority.

The service-role client is used only in server-only code and every inventory query is explicitly scoped by the verified salon and branch. The API route is rate limited and returns a consistent response envelope.

## UI behavior

- Navigation is added for staff, receptionist, manager and admin roles, matching the existing database capability defaults.
- Customer navigation does not expose Inventory.
- Product rows are variant-aware. Each variant displays its own SKU, base unit, packaging options, usable quantity and reorder state.
- Usable stock is branch-specific and excludes the categories already excluded by the canonical database view (reservations, in-transit, supplier/customer/quarantine custody, non-usable stock conditions, expired and recalled batches).
- The page clearly states that it is read-only and does not expose costs or stock-changing controls.

## Verification status

- Live Supabase catalog and grants: inspected read-only.
- TypeScript, lint, unit tests and production build: delegated to the branch CI workflow; no local Docker or live database writes used.
- API/browser acceptance: not yet performed with an authenticated browser session.
- Live database: unchanged by this port.
- Production deployment: not performed.
