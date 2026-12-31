# Professional email verification deployment checklist

Professional signup now uses Supabase Auth's native email-confirmation flow. It does not auto-confirm users and does not use the service-role key to generate a sign-in session.

## Required Supabase project configuration

Apply these settings to the existing `lilland-salon` project only:

1. In **Authentication → Providers → Email**, enable **Confirm email**.
2. Configure a verified custom SMTP sender in **Project Settings → Authentication → SMTP Settings**. Use a domain and sender address controlled by Lilland. Do not use the built-in test sender for production.
3. In **Authentication → URL Configuration**, set the Site URL to the deployed Lilland application origin and allow the exact preview/production callback URLs that are actually used:
   - `https://<lilland-app-origin>/auth/confirm-professional`
   - local development callback only when local testing is required.
4. In **Authentication → Email Templates → Confirm signup**, set the link target to the supplied redirect URL plus the one-time token hash:

```html
<h2>Confirm your Lilland professional account</h2>
<p>Confirm that you own this email address to continue your professional registration.</p>
<p><a href="{{ .RedirectTo }}&amp;token_hash={{ .TokenHash }}&amp;type=email">Verify email address</a></p>
<p>If you did not create this account, you can ignore this message.</p>
```

The application passes `emailRedirectTo` as `/auth/confirm-professional?next=...`, so the template appends the token hash and type to that exact callback URL. Keep email tracking/link rewriting disabled for this template.

## Runtime environment

Set `NEXT_PUBLIC_SITE_URL` to the canonical application origin (for example, the approved preview origin for preview deployments). Do not include a path or trailing slash.

The existing `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` must be configured. The existing server-only Supabase secret/service-role key remains server-side and is used only for consent/application records and rate limiting.

## Acceptance checks

- New professional signup creates an unconfirmed Auth user and does not establish a session.
- The confirmation email is delivered by the configured SMTP sender.
- A valid link establishes a session in the browser that opens it, including a different browser from signup.
- Expired, malformed, reused, or invalid token hashes do not establish a session.
- Resend is rate-limited and does not disclose whether an email is registered.
- Professional onboarding remains blocked until Auth reports `email_confirmed_at`.
- Email verification alone never grants a professional role, approves an application, or bypasses MFA/owner authorization.
- Existing confirmed accounts continue to sign in normally.

No Supabase project settings, production data, or production deployment are changed by this code change.
