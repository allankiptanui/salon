# Google Calendar OAuth setup (local testing)

Google Calendar integration is implemented as one-way salon-to-Google event sync for each customer's or stylist's own calendar. Confirmed bookings are created, reschedules update the same event, and cancellations remove the mapped event. Existing confirmed bookings can be synced manually from Calendar settings.

## 1. Google Cloud setup

1. Create or select a Google Cloud project owned by the salon operator.
2. Enable the **Google Calendar API**.
3. Configure the OAuth consent screen and add the intended test users while the app is in testing mode.
4. Create an OAuth client ID of type **Web application**.
5. Add this authorised redirect URI exactly:

   `http://localhost:3000/api/v1/integrations/google-calendar/callback`

6. Add `http://localhost:3000` as an authorised JavaScript origin if required by the Google OAuth client configuration.
7. Keep the OAuth client secret private. Do not commit it to Git.

The integration requests the `https://www.googleapis.com/auth/calendar.events` scope. It does not request access to read the user's entire calendar.

## 2. Local environment

Copy `.env.example` to `.env.local` and add:

```env
GOOGLE_CALENDAR_CLIENT_ID=your-web-client-id
GOOGLE_CALENDAR_CLIENT_SECRET=your-web-client-secret
GOOGLE_CALENDAR_REDIRECT_URI=http://localhost:3000/api/v1/integrations/google-calendar/callback
GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY=base64-encoded-32-byte-key
GOOGLE_CALENDAR_STATE_SECRET=random-independent-secret
```

Generate the encryption key and OAuth state secret locally:

```bash
openssl rand -base64 32
openssl rand -hex 32
```

The encryption key must decode to exactly 32 bytes. Use different random values for the encryption key and state secret. Store both only in local environment variables or the deployment secret store when a deployment is later authorised.

## 3. Test flow

1. Start the app locally at `http://localhost:3000`.
2. Sign in as a customer or stylist.
3. Open **Calendar sync** in that portal.
4. Connect a Google account and grant calendar event access.
5. Confirm a test booking through the normal payment-confirmation workflow.
6. Verify that one Google Calendar event is created.
7. Reschedule the booking and verify the same event is updated.
8. Cancel the booking and verify the event is removed.
9. Repeat for a stylist account to verify the stylist's own event.
10. Disconnect and verify the saved connection and event mapping are removed from the salon database.

Google Calendar sync failures create an in-app notification; the salon booking remains authoritative. A Google event is not proof that a deposit was paid or an appointment was confirmed.

## 4. Deployment later

Do not deploy as part of this setup. When local testing is complete and deployment is explicitly authorised, add the production callback URI to the Google OAuth client and configure the same environment variables as encrypted Vercel secrets. Do not reuse local callback URLs for production.
