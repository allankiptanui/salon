# Rollback notes — professional application submission and review

Migration: `20261219181057_professional_application_submission_review_v1.sql`

This migration adds two RPCs and does not replace or weaken the existing profile moderation guard or append-only moderation events.

## Validation
1. Run `supabase/tests/professional_application_submission_review_acceptance.sql`.
2. As an eligible professional, submit an application with an active service, configured location/service area, active availability and a submitted/under-review/verified verification record.
3. Confirm the profile becomes `pending_review`, the application becomes `submitted`, and an `application_submitted` event is appended.
4. As a platform admin, exercise approve, request_changes and reject in a non-production test fixture. Confirm profile moderation events and application lifecycle events are appended.
5. Confirm a changes-requested applicant can edit and resubmit; final rejected and approved applications cannot be resubmitted.

## Rollback
Do not delete application or moderation events. First disable the new submission/review UI and API calls. If rollback is necessary, revoke execute from authenticated and drop only these two functions after checking no deployed code calls them:
- `public.submit_professional_application(uuid)`
- `public.review_professional_application(uuid,text,text)`

Do not drop or alter existing moderation tables, triggers, profile status guards, or application data.
