# Phase 2D Sequence 58 — salon media branch authorization

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** existing Lilland Salon (`tqcrorcnawcdlvscztfr`)  
**Migrations applied:** `20261220123455_salon_media_branch_scoped_writer_v1`, `20261220123520_salon_media_writer_null_target_guard_v1`

## Finding

The salon media API used a service-role Storage/database client after `guard('media:manage')`. The permission is available to managers, but the routes did not scope service or staff image changes to the manager's assigned branch. They also allowed managers to change the salon-wide gallery, which has no branch ownership column. Because the service-role client bypasses RLS, the missing branch predicate was an authorization boundary gap.

## Remediation

- Salon-wide gallery upload, caption edits and deletion now require an owner/admin session.
- Service and staff media routes check the target branch against the manager's assigned active branches before upload/deletion.
- Salon-wide services (`branch_id IS NULL`) are restricted to owner/admin.
- Service/staff media mutations now use `public.set_salon_media_target_for_actor(uuid,uuid,text,uuid,text)`, a SECURITY DEFINER RPC with an empty search path and service-role-only EXECUTE.
- The RPC revalidates an active profile and active salon membership, locks the target service/staff row, and for managers locks/rechecks the active branch and active branch assignment before updating.
- It validates the object path is within the salon/service or salon/staff namespace, records an audit event transactionally, and returns the previous path for compensating Storage cleanup.
- The API removes a newly uploaded object if the DB RPC rejects the write; after a successful update it removes the previous object best-effort.
- Existing MIME sniffing, file-size limits, public salon-media bucket behavior and gallery audit trail are preserved.

## Live verification

- The two migrations are applied to the existing Supabase project.
- The writer RPC is SECURITY DEFINER with `search_path=''`; anon and authenticated EXECUTE are false; service_role EXECUTE is true.
- The filename regex accepts a UUID-based JPG path and rejects an executable extension.
- No Storage object was uploaded, replaced or deleted during verification.
- No salon service/staff media row or gallery row was changed by the audit.
- Source-contract tests cover gallery role restriction, active branch membership, target row locking, atomic RPC use, path validation and service-role-only grants.

## Acceptance limits

- CI unit tests passed in run #3593; production build and anonymous/mock browser acceptance were still running when this report was written.
- Authenticated manager-in-branch-A versus target-in-branch-B E2E acceptance remains outstanding because dedicated test identities are unavailable.
- No deployment, merge, branch creation, external message or M-Pesa activation occurred.

**Result:** Service-role salon media writes now have a database-enforced branch boundary; salon-wide gallery operations are owner/admin only.
