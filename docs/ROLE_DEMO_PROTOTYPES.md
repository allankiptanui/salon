# Lilland Salon — role portal prototypes

**Branch:** `feature/six-role-portal-demos`  
**Base:** `integration/lilland-real-world-platform`  
**Status:** Standalone UX prototypes. No production routes, data or permissions are changed.

## Screens included

| Role | Screen 1 | Screen 2 |
|---|---|---|
| Admin | Business overview | Access and governance |
| Owner | Portfolio | Policies and approvals |
| Manager | Branch operations | Team and performance |
| Receptionist | Front desk and arrivals | Walk-ins and checkout |
| Staff | My day | My performance |
| Customer | Book an appointment | My appointments |

## Preview

Start the existing Next.js app and open `http://localhost:3000/role-demos/`. The pages are static files under `public/`, so they do not add routes or require a backend.

## Interactions and visual system

- Responsive side navigation, metrics, cards, tables and forms.
- Light, dark and high-contrast theme cycling; preference is stored locally in the browser.
- Search, form validation, simulated status actions and live toast feedback.
- Keyboard focus styling, semantic labels and reduced-motion support.
- Shared ivory, champagne and charcoal visual direction.

## Production boundaries

- All people, branch names, bookings and financial figures are illustrative.
- Buttons and forms are browser-side simulations only.
- No Supabase, M-Pesa, email, SMS or WhatsApp request is made.
- The current production role union is customer, staff, receptionist, manager and admin. Owner membership is represented through the admin session role in the integration branch. The Owner screens are a distinct design concept, not a new production auth role.
- Production authorization must remain in server-side session checks, permission helpers, tenant/branch scoping, RLS, database constraints/RPCs and audit records.

## Suggested acceptance checks

1. Open the index and each of the 12 pages.
2. Check responsive behavior at desktop and mobile widths.
3. Cycle all three themes and reload to confirm the selected theme persists.
4. Search the receptionist and manager tables.
5. Submit the demo forms with valid and invalid values.
6. Verify simulated status changes and toast feedback.
7. Confirm no button claims to have completed a real booking, payment, refund or authorization change.
