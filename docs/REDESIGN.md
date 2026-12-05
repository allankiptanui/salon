# Frontend redesign: summary

## 1. Audit (what the app was)
- Working backend and portals for four roles, but a utilitarian look: one shared header with text links, no public website (a single landing block), a plain list-style booking form, hand-made modal dialogs duplicated in five places, tables and cards styled ad hoc, and bare login pages.
- No images anywhere, no design tokens beyond a few colours, no breadcrumbs, no calendar views, no customer profile page.

## 2. Design direction
- **Mood:** warm, calm, premium. Ivory page, white surfaces, champagne highlights, charcoal text, restrained gold. Dark mode supported.
- **Type:** Cormorant Garamond for headings (editorial serif), Inter for the interface.
- **Gold is decorative only** (hairlines, rings, progress). Text and controls use darker colours; every text and control pair was checked against WCAG AA.
- **Motion:** short fades and rises; everything is switched off for visitors who prefer reduced motion.
- **No invented content:** sections without data hide; no testimonials, stock photos or fake staff.

## 3. What was built
| Phase | Delivered |
|---|---|
| R1 | Tokens, components (Dialog/ConfirmDialog, Toast, StatusBadge, StatCard, PageHeader, EmptyState, Skeleton, Pagination, Logo), dashboard shell (collapsible sidebar, mobile drawer, breadcrumbs, bell, profile menu, skip link), `/app` noindex |
| R2 | Public site (home, services, gallery with lightbox, sitemap, robots, JSON-LD), photo uploads (gallery, service, stylist), opening hours setting, migration 0007 |
| R3 | Four-step booking (service, stylist, calendar + grouped time slots, review) with confirmation screen and add-to-calendar file |
| R4 | Redesigned dashboards for every role, calendar (day, week, month), bookings table, customer list and customer profile page, reports summary, restyled appointments and headers |
| R5 | Split-screen auth pages, show/hide password, inline validation, password strength hint, safe "return to where you were" after sign-in |

## 4. Backend
Unchanged in behaviour. Additions only: migration `0007_media.sql`, `/api/v1/salon/manage/media` (upload/delete), a stylist introduction route, extra fields (image, photo) on the services API. Booking, status rules and permissions are untouched, apart from the new `media:manage` permission for managers and admins.

## 5. Dependencies
None added or changed.

## 6. Tests
Logic tests (vitest): permissions, portal, staff, manager, admin, nav, media (upload rules), redesign (calendar maths, slot grouping, .ics, auth helpers, customer stats). SQL: migrations 0001 to 0007 applied on Postgres 16, 0007 re-run safely.

## 7. Known limits and next steps
- Visual checks were done on plain-CSS previews, not in the real app. Run it and look at every role.
- Fonts download at build time (`next/font/google`), so the build machine needs internet access.
- There are no automated browser (end-to-end) or accessibility scans yet. Planned with the later testing module.
- M-Pesa payments, email/SMS notifications, load tests and deployment docs are the next modules.
- Testimonials: add when there are real reviews to show.

## 8. Run it
```
npm install
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```
Run `supabase/migrations/0007_media.sql` in the Supabase SQL Editor first and set `NEXT_PUBLIC_SITE_URL` in `.env.local`.

## 9. Files
**Created (49):**
- `app/(site)/gallery/page.tsx`
- `app/(site)/layout.tsx`
- `app/(site)/page.tsx`
- `app/(site)/services/page.tsx`
- `app/api/v1/salon/manage/media/[id]/route.ts`
- `app/api/v1/salon/manage/media/route.ts`
- `app/app/[role]/calendar/page.tsx`
- `app/app/[role]/customers/[id]/page.tsx`
- `app/app/[role]/gallery/page.tsx`
- `app/app/layout.tsx`
- `app/robots.ts`
- `app/sitemap.ts`
- `components/auth/auth-layout.tsx`
- `components/auth/password-input.tsx`
- `components/media/gallery-manager.tsx`
- `components/media/image-field.tsx`
- `components/media/upload.ts`
- `components/shell/icons.tsx`
- `components/shell/shell.tsx`
- `components/shell/sidebar.tsx`
- `components/shell/topbar.tsx`
- `components/site/footer.tsx`
- `components/site/gallery-grid.tsx`
- `components/site/header.tsx`
- `components/site/photo.tsx`
- `components/ui/date-picker.tsx`
- `components/ui/dialog.tsx`
- `components/ui/empty-state.tsx`
- `components/ui/logo.tsx`
- `components/ui/page-header.tsx`
- `components/ui/pagination.tsx`
- `components/ui/skeleton.tsx`
- `components/ui/stat-card.tsx`
- `components/ui/status-badge.tsx`
- `components/ui/toast.tsx`
- `lib/media.ts`
- `lib/nav.ts`
- `lib/salon/auth.ts`
- `lib/salon/calendar.ts`
- `lib/salon/crm.ts`
- `lib/salon/format.ts`
- `lib/salon/ics.ts`
- `lib/site-const.ts`
- `lib/site-url.ts`
- `lib/site.ts`
- `supabase/migrations/0007_media.sql`
- `tests/media.test.ts`
- `tests/nav.test.ts`
- `tests/redesign.test.ts`

**Modified (42):**
- `README.md`
- `app/api/v1/salon/manage/staff/[id]/route.ts`
- `app/api/v1/salon/services/route.ts`
- `app/app/[role]/appointments/page.tsx`
- `app/app/[role]/audit/page.tsx`
- `app/app/[role]/book/page.tsx`
- `app/app/[role]/bookings/page.tsx`
- `app/app/[role]/customers/page.tsx`
- `app/app/[role]/history/page.tsx`
- `app/app/[role]/hours/page.tsx`
- `app/app/[role]/layout.tsx`
- `app/app/[role]/notifications/page.tsx`
- `app/app/[role]/page.tsx`
- `app/app/[role]/profile/page.tsx`
- `app/app/[role]/reports/page.tsx`
- `app/app/[role]/schedule/page.tsx`
- `app/app/[role]/services/page.tsx`
- `app/app/[role]/settings/page.tsx`
- `app/app/[role]/team/page.tsx`
- `app/app/[role]/users/page.tsx`
- `app/forgot-password/page.tsx`
- `app/globals.css`
- `app/layout.tsx`
- `app/login/page.tsx`
- `app/reset-password/page.tsx`
- `app/signup/page.tsx`
- `components/auth-form.tsx`
- `components/booking-wizard.tsx`
- `components/cancel-button.tsx`
- `components/profile-forms.tsx`
- `components/service-manager.tsx`
- `components/settings-forms.tsx`
- `components/staff-editor.tsx`
- `components/status-actions.tsx`
- `components/user-actions.tsx`
- `env.example`
- `lib/permissions.ts`
- `lib/salon-schemas.ts`
- `lib/settings.ts`
- `middleware.ts`
- `next.config.mjs`
- `tailwind.config.ts`

**Removed:** `app/page.tsx` (replaced by `app/(site)/page.tsx`), `components/sign-out.tsx` (replaced by the profile menu).
