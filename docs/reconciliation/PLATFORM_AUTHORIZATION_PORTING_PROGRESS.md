# Platform Authorization Porting Progress

Date: 2026-12-27
Target branch: `integration/full-reconciliation`
Donor branch: `security/platform-capability-remediation`

## Result

The platform-owner application authorization implementation was already present on the integration branch at the start of this porting pass. The following paths were compared against the donor branch and their Git blob SHAs matched exactly:

- `lib/platform-owner.ts`
- `lib/platform-capabilities.ts`
- `lib/platform-global-suspension.ts`
- `app/api/platform-owner/global-suspension/route.ts`
- `app/platform-owner/actions.ts`
- `app/platform-owner/accounts/page.tsx`
- `app/platform-owner/capabilities/page.tsx`
- `app/platform-owner/security-audit/page.tsx`
- `app/platform-owner/subscriptions/page.tsx`
- `app/platform-owner/page.tsx`

No duplicate application source was written.

## Ported source and acceptance coverage

Restored five already-applied platform authorization migration source files from the donor branch. Restored three structural SQL acceptance scripts:

- `supabase/tests/platform_capability_authorization_acceptance.sql`
- `supabase/tests/marketplace_moderation_capability_acceptance.sql`
- `supabase/tests/subscription_catalogue_capability_acceptance.sql`

All eight restored files were fetched again from both branches. Every integration blob SHA exactly matches its donor blob SHA.

## Authorization implementation observations

- Platform-owner and capability server helpers are request-bound and server-only; the owner helper verifies Auth claims and uses a service-role predicate only after resolving the request subject.
- The global suspension route delegates to a server handler that checks the owner gate, validates target UUID/state/reason, and calls the transactional database RPC through the request-bound Supabase client.
- Capability and subscription management actions/pages are already present in integration; this pass did not duplicate them.
- The live database catalog inspection found RLS enabled but not forced on the three private platform authority tables.
- Public capability and owner RPC ACLs observed in the live catalog include authenticated EXECUTE for selected functions. The SECURITY DEFINER functions inspected had an empty search path setting. This catalog evidence does not replace per-function body review or authenticated allow/deny acceptance.
- Structural SQL scripts explicitly state that behavioral JWT-fixture tests must run only in a disposable Supabase environment.

## Safety boundary

- Migration files were restored as source history only. **None was applied or replayed.**
- Live Supabase inspection was read-only; no rows, policies, grants, functions, or schema were changed.
- SQL acceptance scripts were not executed against the live project.
- No build, typecheck, Vitest run, browser acceptance, production deployment, or merge to `main` is claimed.
- The existing `lilland-salon` project remains the only database target. Production deploy and live DB writes remain separately gated.

## Next verification

Run the platform authorization unit tests and the three SQL structural acceptance scripts in an isolated disposable Supabase environment. Add authenticated owner/non-owner/MFA fixtures for allow/deny behavior before treating global suspension, capability grant/revoke, or moderator access as release-accepted.
