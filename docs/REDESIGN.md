# Lilland Salon — Frontend Design System

This document describes the design system currently implemented in `app/globals.css` and `components/ui/`. The CSS source is authoritative; update this document whenever those tokens or shared components change.

## Visual direction

- Premium, calm salon identity: ivory, champagne, charcoal and restrained gold.
- Operational clarity takes priority over decoration.
- Desktop dashboards use a collapsible sidebar; mobile/tablet use a drawer and stacked content.
- The system supports light, dark, high-contrast, larger-text, underlined-link and reduced-motion preferences.

## Typography

| Use | Current implementation |
|---|---|
| Display/headings | Georgia, Times New Roman, serif |
| Interface/body | Inter with system UI fallbacks |
| Body copy | Usually 14–16px |
| Labels/helper text | Usually 11–13px |
| Page headings | 30px base, 36px from the small breakpoint |

No build-time Google Fonts download is required. The browser uses the configured system stacks.

## Colour tokens

Values are RGB channels in CSS custom properties so Tailwind opacity utilities remain available.

| Token | Light value | Purpose |
|---|---|---|
| `--bg` | 250 247 242 | Ivory page background |
| `--card` | 255 255 255 | Cards and form surfaces |
| `--champagne` | 241 232 214 | Active navigation and soft highlights |
| `--line` | 228 218 203 | Borders and dividers |
| `--fg` | 36 33 30 | Primary text |
| `--muted` | 106 97 87 | Secondary text |
| `--brand` | 128 97 46 | Links and high-contrast brand actions |
| `--brand-fg` | 255 255 255 | Text on brand surfaces |
| `--gold` | 169 133 71 | Decorative accents only |
| `--ink` | 28 25 23 | Primary buttons |
| `--danger` | 180 35 24 | Errors and destructive actions |
| `--ok` | 27 115 69 | Success states |

Dark mode and high-contrast overrides are defined in `app/globals.css`. Gold is decorative and must not be used as the only text/control contrast colour.

## Shared component contracts

| Component | Responsibility |
|---|---|
| `PageHeader` | Consistent page title, description and action alignment |
| `StatusBadge` | One shared status label/tone mapping for appointment, payment, queue and account states |
| `StatCard` | KPI label, value, hint and optional trend |
| `EmptyState` | Clear no-data explanation and optional next action |
| `Skeleton` / `CardSkeleton` | Loading placeholders with an accessible loading status |
| `Dialog` / `ConfirmDialog` | Native dialog, focus containment, Escape handling and confirmation |
| `ToastProvider` | Short-lived success/error feedback |
| `Pagination` | Server-rendered pagination that preserves caller filters |
| `DatePicker` | Keyboard-operable day selection with min/max constraints |

## Interaction standards

- Buttons use `.btn`, `.btn-gold`, `.btn-ghost` and `.btn-danger`.
- Inputs use `.field`; labels use `.label`; helper/error text use `.help` and `.error-text`.
- Interactive controls target at least 44px height unless a compact secondary control is appropriate.
- Focus is visible through the global `:focus-visible` rule.
- Disabled controls communicate their state and cannot submit.
- Destructive actions require explicit confirmation.
- Loading, empty, error and success states should be present for every data-dependent operation.
- Status is never communicated by colour alone; a readable label is always rendered.
- Reduced-motion settings disable animation and smooth scrolling.

## Responsive layout rules

- Below 640px: single-column content, stacked cards, mobile drawer and agenda/list versions of dense schedules.
- 640–1023px: compact multi-column layouts where content remains readable.
- 1024px and above: collapsible sidebar and desktop scheduling/reporting layouts.
- Tables may scroll horizontally; critical actions must not be hidden off-screen.
- Calendars should become agenda lists on narrow screens rather than compressing desktop columns.

## Accessibility target

Target WCAG 2.2 AA. Existing foundations include keyboard focus styling, native dialogs, reduced-motion support, accessible date buttons, semantic navigation and text-labelled status badges. Remaining acceptance must include keyboard-only, screen-reader, contrast, touch-target, zoom and responsive testing.

## Engineering rules

1. Keep tokens in `app/globals.css`; avoid new one-off colours when an existing semantic token applies.
2. Reuse shared UI components instead of implementing a role-specific variant without a concrete need.
3. Keep business status semantics in `lib/salon/status-presentation.ts`, not scattered inline class maps.
4. Do not add visual effects that slow reception, scheduling or cash operations.
5. Do not add font or icon dependencies without a demonstrated benefit.
6. Validate shared component changes with unit tests and role-by-role browser checks.


## Redesign R6: role-responsive settings and compact workspaces

- Forest luxury is the default theme (forest green, warm cream and restrained gold); Soft ivory, Evergreen dark and system themes are available per user.
- Personal preferences include compact / comfortable density, text size, contrast, reduced motion and link underlining. Preferences sync through the existing per-user workspace-preferences API and never change another user's display.
- Every role has a Settings & policies hub. It exposes personal preferences to everyone and filters business settings by role. Admin configuration, policy editing and integration guidance sit in collapsible panels.
- The mobile shell has a four-item role-specific bottom navigation; the existing drawer retains access to the full menu. Desktop retains the grouped sidebar and tighter page spacing.
- Management dashboards keep KPIs, decision queues and recent appointments visible while secondary exceptions, cash controls, branch details and charts are collapsed by default.
- Guest booking requires acceptance of the published booking and cancellation policy versions. Marketing consent is separate, optional and unchecked by default. A transactionally wrapped booking RPC records accepted policy versions and carries the consent records onto the customer account when the guest claims it.
- Do not publish generic generated legal wording without review for Kenyan consumer, privacy, employment and tax requirements.
