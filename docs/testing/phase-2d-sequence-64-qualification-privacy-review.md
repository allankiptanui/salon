# Phase 2D Sequence 64 — public professional qualification privacy boundary

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Scope

Reviewed the public professional-profile wrapper's qualification projection and the underlying `professional_qualifications` table schema, RLS, policies, grants and row counts.

## Findings

- `professional_qualifications` has RLS enabled and no direct anon/authenticated policies.
- The only table grants among `anon`, `authenticated` and `service_role` are held by `service_role`; anon/authenticated have no direct SELECT or write grants.
- The public SECURITY DEFINER wrapper selects only rows with `is_public = true` and projects a bounded set of qualification metadata: type, title, institution, issue/expiry dates, verification status and expiry boolean.
- The private helper ACL was separately restricted in Sequence 59; the public wrapper is the intended anonymous/authenticated entry point.
- Live table currently contains zero qualification rows, including zero public rows.
- No qualification-specific public API route or direct client table writer was found in the current API route tree.

## Disposition

No direct table-access bypass was found. The explicit `is_public` predicate is the public disclosure boundary; verification status is included in the public projection rather than hidden, so consumers can distinguish self-attested and reviewed qualifications. No schema, policy, grant or row changes were justified.

## Acceptance limits

- No populated qualification fixture exists for testing public/private toggles.
- Authenticated provider-owner and anonymous public-wrapper fixture acceptance remains outstanding.
- The wrapper's empty search path and private helper owner-only ACL were verified in prior sequences.

**Result:** Qualification metadata remains inaccessible through direct anon/authenticated table access and is exposed publicly only through the explicit public-profile projection.
