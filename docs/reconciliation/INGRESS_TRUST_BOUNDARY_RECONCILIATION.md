# Ingress trust-boundary reconciliation

**Target:** `integration/full-reconciliation`  
**Scope branch:** `security/ingress-client-identity-hardening`  
**Review basis:** source inspection of the integration head after PR #36, plus Vercel's published request-header contract.

## Confirmed finding — professional signup did not fail closed on missing client identity

`app/api/v1/professionals/signup/route.ts` previously read `x-real-ip` first and then the first `x-forwarded-for` value directly. If neither header was present, it continued with an empty client address, skipped the IP-based rate-limit bucket, and stored a null IP hash with the consent record.

This was inconsistent with customer signup and guest-invite resend, which use the shared `trustedClientIp` helper and return an unavailable response when the ingress identity cannot be established.

## Correction

The professional signup route now:

1. Uses the shared server-only `trustedClientIp` helper.
2. Returns HTTP 503 with `request_identity_unavailable` before creating an Auth identity if no valid ingress address is available.
3. Always applies the IP rate-limit bucket when proceeding.
4. Hashes the same validated address for the consent record.

The shared helper prefers `x-vercel-forwarded-for`, validates the selected value with Node's IP parser, and returns null for missing or malformed identity. The deployment must continue to rely on the hosting ingress to overwrite/strip client-supplied forwarding headers. Vercel documents that it overwrites `X-Forwarded-For` to prevent IP spoofing and that `x-vercel-forwarded-for` preserves the corresponding value when another proxy sits in front of Vercel.

## Regression coverage

- `tests/request-identity.test.ts`: preferred Vercel header, valid ingress fallback, first forwarded address, malformed and missing values.
- `tests/professional-signup-route.test.ts`: missing identity fails closed before Auth user creation; the IP limiter uses the Vercel-preserved address when headers disagree; existing signup, consent rollback and rate-limit cases remain covered.

## Host and redirect review boundary

- `middleware.ts` does not directly read `x-forwarded-host` or `x-forwarded-proto`.
- `app/auth/callback/route.ts` constructs its redirect from `request.url`'s origin, while restricting the continuation path to a local absolute path. Source inspection alone does not establish whether a forged Host value can reach the deployed function; Vercel's routing/host validation is part of that trust boundary.
- No host-header exploit was demonstrated in this pass. Verify the actual preview ingress and callback host behavior in authenticated browser acceptance before treating this as closed. Do not weaken the local-path redirect validation.

## Verification boundary

This is an application-source and test change only. It does not change database schema, authorization RPCs, migrations, live Supabase data, payment configuration, or deployment configuration. No live database writes or production deployment are authorized by this change.
