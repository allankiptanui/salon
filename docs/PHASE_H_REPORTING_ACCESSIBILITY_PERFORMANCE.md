# Phase H — Reporting, Accessibility and Performance

**Target branch:** `phase-2-payment-completion`  
**Scope:** Reporting correctness, accessible interaction feedback and bounded data loading  
**Deployment:** No manual deployment, promotion or merge

## Implemented

- Added `fetchAllPages`, a bounded PostgREST pagination helper that reads stable pages up to 10,000 rows and explicitly marks truncated results.
- Added unit tests for full pagination, query errors and row-cap truncation.
- Performance metrics now paginate appointments, time entries, commissions, tips, overtime and reviews rather than relying on a single `.limit(10000)` request that may be capped by Supabase `max_rows`.
- Performance reviews are scoped through their related appointments, preventing a selected branch report from including reviews earned at another branch by a cross-branch stylist.
- Manager performance filters now support the “All authorised branches” option.
- Customer report history and manager financial/operational report queries now paginate.
- Manager report ratings are scoped to the selected branch through the reviewed appointment.
- Financial report totals are marked unavailable when a query fails or reaches the 10,000-row cap; partial payment totals are not presented as authoritative.
- Confirmation dialogs now connect descriptions with `aria-describedby`.
- Error toasts use assertive announcements; success toasts remain polite.

## Accessibility foundations verified in source

- Global visible focus indicators and high-contrast focus styling.
- Reduced-motion support in CSS and user preferences.
- Larger text, high-contrast and underlined-link preferences.
- Native dialog semantics with `aria-labelledby`, focus handling and Escape support.
- Toast announcements through live regions.
- Status labels are text-based and do not rely on colour alone.
- Bar charts expose an accessible SVG label and a screen-reader-only data table.

## Acceptance outstanding

- Test keyboard-only navigation across all portals, including sidebars, dialogs, date pickers, calendar controls and table actions.
- Test screen-reader announcement order for errors, success messages, loading states and confirmation dialogs.
- Test zoom at 200% and 320px viewport width without losing primary actions.
- Verify dark, high-contrast, larger-text and reduced-motion preferences on customer, reception, staff, manager and admin screens.
- Seed more than 1,000 rows in performance and reports; verify all pages are read and totals match SQL aggregates.
- Seed more than 10,000 rows; verify the report is marked incomplete and partial totals are not presented as final.
- Verify branch-specific performance ratings exclude reviews from other branches.
- Verify report exports use the same filters and date boundaries as on-screen metrics.
- Verify PostgREST pagination ordering remains stable when multiple records share the same timestamp.

## Known limits

- Pagination is intentionally bounded at 10,000 rows per report dataset. A larger dataset must be narrowed or moved to a database aggregation/export workflow.
- Browser-based visual, keyboard and screen-reader acceptance remains outstanding.
- No deployment or production configuration was changed.
