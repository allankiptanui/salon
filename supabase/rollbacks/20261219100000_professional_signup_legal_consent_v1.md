# Rollback notes — professional signup legal consent

Migration: `20261219181043_professional_signup_legal_consent_v1.sql`

## Forward validation

Run `supabase/tests/professional_signup_consent_security_acceptance.sql` after applying the migration in an isolated Supabase project. It checks that the table exists, RLS is enabled, `anon` and `authenticated` have no direct table privileges, and `service_role` can insert.

Inspect the current consent records with a privileged read-only query:

```sql
select terms_version, privacy_version, count(*) as accepted_accounts,
       min(accepted_at) as first_acceptance, max(accepted_at) as latest_acceptance
from public.professional_signup_consents
group by terms_version, privacy_version
order by terms_version, privacy_version;
```

Also verify that professional signup creates an `auth.users` identity with `email_confirmed_at is null`, creates its normal `public.profiles` row through the existing auth trigger, and creates no `public.salon_customers` row.

## Rollback

Do not automatically drop this table after any real signup has occurred. Consent evidence may be needed for compliance, dispute handling or legal retention. If rollback is approved before any real records exist, first export and preserve any rows, then run:

```sql
drop index if exists public.professional_signup_consents_user_accepted_idx;
drop table if exists public.professional_signup_consents;
```

The auth signup route must be disabled or reverted in the same release before dropping the table. Do not delete auth users as part of a schema rollback. If consent records exist, prefer a forward fix and retain the records under the approved retention policy.
