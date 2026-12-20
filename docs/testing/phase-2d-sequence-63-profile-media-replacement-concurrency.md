# Phase 2D Sequence 63 — professional profile-media replacement concurrency

**Branch:** `feature/independent-marketplace-booking`

## Scope

Reviewed `POST /api/v1/professionals/profile-media`, its authenticated upload flow, professional-profile RLS boundary, private portfolio bucket policy and existing endpoint contract tests.

## Finding

The route uploaded a new avatar/cover object and then updated the profile path using only profile/provider/user predicates. Two concurrent uploads could both read the same old path and both update successfully. The last write would win, but the earlier newly uploaded object could be orphaned because each request only attempted to delete the original path. This was a storage lifecycle/integrity issue rather than an authorization bypass.

## Remediation

Updated the route to use a compare-and-swap update on the selected `avatar_path` or `cover_path`:

- If the previously read path was null, update only while the database column remains null.
- If the previous path was non-null, update only while it still equals the previously read path.
- Request the updated row with `select('id').maybeSingle()` so a zero-row concurrent conflict is detected.
- If the update errors or loses the compare-and-swap, remove the newly uploaded object and return HTTP 409.
- Only after a successful compare-and-swap is the prior scoped object removed.

Existing authentication, confirmed-email, active owner membership, active independent provider, own-profile, file type/size and provider/profile path checks remain unchanged.

## Tests

Extended `tests/professional-profile-media-upload-route.test.ts` to cover:

- conditional null-path replacement,
- compare-and-swap against an existing path,
- cleanup of a newly uploaded object when another request wins first.

## Verification limits

- Source changes and tests are committed; CI is pending.
- No Storage objects or profile rows were changed during this review.
- Live concurrent upload testing needs an isolated professional profile and Storage fixture.

**Result:** Concurrent profile-media replacements now have an explicit compare-and-swap winner; losing uploads are cleaned up instead of being silently orphaned.


CI note: initial runs #3640–#3643 found the old mock did not support the new compare-and-swap query and the new previous-path fixture inferred `null` too narrowly. The mock and fixture typing were corrected; CI rerun #3649 is queued. Do not treat Sequence 63 as CI-passed until that rerun succeeds.
