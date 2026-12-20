# Phase 2D Sequence 62 — complete Storage bucket and object-policy inventory

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** existing Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Live bucket inventory

| Bucket | Visibility | Max file size | Allowed MIME types | Intended use |
|---|---|---:|---|---|
| `salon-media` | Public | 5 MiB | JPEG, PNG, WebP | Salon gallery, service and staff imagery |
| `professional-portfolio` | Private | 50 MiB | JPEG, PNG, WebP, MP4 | Independent-provider portfolio |
| `professional-verification` | Private | 15 MiB | JPEG, PNG, WebP, PDF | Provider verification evidence |

`storage.objects` and `storage.buckets` both have RLS enabled. The standard anon/authenticated table grants are present, but object access is constrained by the active Storage policies. The bucket configuration itself is not directly writable through a user policy.

## Object policy inventory

Five `storage.objects` policies are present:

- `professional_portfolio_member_upload` — authenticated insert only; object path must match provider-account/profile folders and actor must be the active professional or an active provider manager.
- `professional_portfolio_member_read` — authenticated provider-account members only; access is checked through the active provider membership helper.
- `professional_portfolio_member_update` — authenticated owner/profile or provider manager, with the same path scope in both USING and WITH CHECK.
- `professional_portfolio_member_delete` — authenticated owner/profile or provider manager, with active-profile/provider-manager checks.
- `professional_verification_private_upload` — authenticated insert only; requires an active profile, the actor's own professional profile, a linked verification row in `not_submitted` or `rejected` state, and matching provider/profile/verification folder segments.

There are no `storage.objects` policies for `salon-media`. It is a public-read bucket; user roles cannot directly insert/update/delete its objects through an RLS policy. Upload and removal are performed through server routes using the service-role client.

## Application writer/read paths

- Salon gallery/service/staff uploads and removals: `/api/v1/salon/manage/media` and `/api/v1/salon/manage/media/[id]`. The routes validate image MIME by sniffing bytes and enforce the 5 MiB limit. Sequence 60 added owner/admin-only global gallery changes and an atomic branch-scoped service/staff writer RPC.
- Independent portfolio upload: browser client writes to the private `professional-portfolio` bucket, then inserts a portfolio row. The Storage policy and DB record trigger bind the object path to the same provider account and professional profile. Failed DB insertion compensates by removing the uploaded object.
- Independent portfolio public read: `/api/marketplace/portfolio/[id]` signs a short-lived URL only after approved moderation, consent, public visibility, published/discoverable profile, active provider and active published service checks.
- Public professional avatar/cover read: `/api/marketplace/professionals/[id]/media/[kind]` validates media kind and path prefix, then signs a short-lived URL only for published/discoverable active profiles with an active published service.
- Professional verification upload: browser client writes to the private `professional-verification` bucket, then inserts a verification-document row and advances verification state. Storage policy binds the object to the actor's own active profile and a valid verification row.
- Verification evidence read: admin endpoint requires an active administrator session and signs a short-lived URL for review; there is no authenticated Storage SELECT policy for verification evidence.

## Security assessment

- No public-read path was found for verification evidence.
- Portfolio objects remain private in Storage; public exposure occurs only through the explicit short-lived signed-URL endpoint after moderation, consent and discoverability checks.
- The DB portfolio guard binds the media path to the item's provider/profile; the publication trigger prevents self-approval/public visibility, and Sequence 54 freezes approved content fields until re-moderation.
- The salon-media public bucket is intentionally public for business imagery. Its object writes are server-side only, and Sequence 60 now enforces active actor and branch scope for service/staff media mutations.
- Object cleanup is compensating/best-effort after DB mutation. A failed removal can leave an orphaned object, but does not grant access to the private portfolio or verification buckets.
- No new cross-bucket read/write or cross-provider object-path bypass was confirmed in this inventory.

## Acceptance limits

- Read-only live schema/policy/bucket inspection and static route/component review only.
- No Storage object was uploaded, downloaded, signed, replaced or deleted during this sequence.
- No bucket setting, RLS policy, grant, row, provider, verification record or profile was changed.
- Authenticated cross-provider Storage denial, suspended-profile denial and admin verification-read acceptance still require isolated test identities.
- No deployment, merge, external message, payment, M-Pesa activation or subscription enforcement occurred.

**Result:** All three live Storage buckets, five object policies and known upload/read paths are now documented. Storage writer coverage is substantially more complete, but authenticated acceptance and remaining non-Storage trigger/helper linkage are still release gates.
