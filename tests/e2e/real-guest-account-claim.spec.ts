import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { readFile, writeFile } from 'node:fs/promises';

const fixturePath = process.env.E2E_FIXTURE_PATH || '/tmp/lilland-e2e-fixture.json';
const mailpit = process.env.E2E_MAILPIT_URL || 'http://127.0.0.1:8025';

async function verificationMessage(email: string): Promise<{ link: string; subject: string; text: string; html: string } | null> {
  const response = await fetch(new URL('/api/v1/messages?start=0&limit=100', mailpit));
  if (!response.ok) throw new Error('Mailpit message listing failed: ' + response.status);
  const listing = await response.json();
  const matches = (listing.messages || []).filter((item: any) =>
    (item.To || []).some((recipient: any) => String(recipient.Address ?? recipient).toLowerCase() === email.toLowerCase())
  );
  if (!matches.length) return null;
  if (matches.length !== 1) throw new Error('Expected exactly one account-verification email for the disposable guest.');

  const detailResponse = await fetch(new URL('/api/v1/message/' + encodeURIComponent(matches[0].ID), mailpit));
  if (!detailResponse.ok) throw new Error('Mailpit message read failed: ' + detailResponse.status);
  const detail = await detailResponse.json();
  const text = String(detail.Text || '');
  const html = String(detail.HTML || '');
  const body = text + '\n' + html;
  const match = body.match(/https?:\/\/[^\s"'<>]+/);
  const link = match?.[0]?.replace(/&amp;/g, '&');
  if (!link) return null;
  return { link, subject: String(detail.Subject || ''), text, html };
}

async function waitForVerificationMessage(email: string) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const message = await verificationMessage(email);
    if (message) return message;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Actual verification message did not arrive in local Mailpit within 30 seconds.');
}

test('real guest booking, Supabase email verification, password setup and database claim @real-e2e', async ({ page }) => {
  // Load disposable-only credentials and fixture only when this tagged test runs.
  // Playwright still imports filtered test files during ordinary mocked E2E runs.
  const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
  const supabaseUrl = process.env.E2E_SUPABASE_URL!;
  const serviceRole = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY!;
  const publishableKey = process.env.E2E_SUPABASE_PUBLISHABLE_KEY!;
  if (!supabaseUrl || !serviceRole || !publishableKey) throw new Error('Real E2E Supabase credentials are required.');
  const admin = createClient(supabaseUrl, serviceRole, { auth: { persistSession: false, autoRefreshToken: false } });
  await page.goto('/');

  // Use the real browser fetch so the Set-Cookie response is stored by Chromium.
  const bookingResult = await page.evaluate(async (payload) => {
    const response = await fetch('/api/v1/public/booking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': payload.idempotencyKey },
      body: JSON.stringify(payload.booking)
    });
    return { status: response.status, body: await response.json() };
  }, {
    idempotencyKey: fixture.idempotencyKey,
    booking: {
      branchId: fixture.branchId,
      serviceId: fixture.serviceId,
      staffId: fixture.staffUserId,
      startsAt: fixture.startsAt,
      fullName: 'E2E Guest Customer',
      email: fixture.customerEmail,
      phone: '',
      recipientAge: 28,
      recipientName: 'E2E Guest Customer',
      notes: 'Automated real integration test',
      acceptedPolicyVersionIds: fixture.policyIds,
      marketingConsent: false
    }
  });

  expect(bookingResult.status, JSON.stringify(bookingResult.body)).toBe(201);
  const appointmentId = bookingResult.body.data.id as string;
  const duplicateBookingResult = await page.evaluate(async (payload) => {
    const response = await fetch('/api/v1/public/booking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': payload.idempotencyKey },
      body: JSON.stringify(payload.booking)
    });
    return { status: response.status, body: await response.json() };
  }, {
    idempotencyKey: fixture.idempotencyKey,
    booking: {
      branchId: fixture.branchId,
      serviceId: fixture.serviceId,
      staffId: fixture.staffUserId,
      startsAt: fixture.startsAt,
      fullName: 'E2E Guest Customer',
      email: fixture.customerEmail,
      phone: '',
      recipientAge: 28,
      recipientName: 'E2E Guest Customer',
      notes: 'Automated real integration test',
      acceptedPolicyVersionIds: fixture.policyIds,
      marketingConsent: false
    }
  });
  expect(duplicateBookingResult.status).toBe(201);
  expect(duplicateBookingResult.body.data.id).toBe(appointmentId);
  fixture.appointmentId = appointmentId;
  await writeFile(fixturePath, JSON.stringify(fixture), { mode: 0o600 });

  const claimCookie = (await page.context().cookies()).find(cookie => cookie.name === 'lilland_guest_claim');
  expect(claimCookie?.httpOnly, 'guest claim token must be HTTP-only').toBe(true);
  expect(claimCookie?.value).toBeTruthy();

  const { data: pendingAppointment, error: pendingError } = await admin.from('appointments')
    .select('id,customer_id,guest_email,status').eq('id', appointmentId).single();
  expect(pendingError).toBeNull();
  expect(pendingAppointment?.customer_id).toBeNull();
  expect(pendingAppointment?.guest_email).toBe(fixture.customerEmail);
  expect(pendingAppointment?.status).toBe('pending');

  await page.goto('/signup?guestBooking=1');
  await expect(page.getByRole('heading', { name: 'Create your account.' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue(fixture.customerEmail);
  await expect(page.getByLabel('Email')).toHaveAttribute('readonly', '');
  await expect(page.getByLabel('Password')).toHaveCount(0);
  await page.getByLabel('Full name').fill('E2E Guest Customer');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('status')).toContainText('verification email has been sent');

  const { data: profile, error: profileError } = await admin.from('profiles')
    .select('id,email,role').eq('email', fixture.customerEmail).single();
  expect(profileError).toBeNull();
  expect(profile, 'signup must create a customer profile').toBeTruthy();
  if (!profile) throw new Error('Signup did not create the expected customer profile.');
  expect(profile.role).toBe('customer');

  const { data: beforeVerification } = await admin.auth.admin.getUserById(profile.id);
  expect(beforeVerification.user?.email_confirmed_at, 'customer must remain unverified before opening the email').toBeFalsy();

  const invitation = await waitForVerificationMessage(fixture.customerEmail);
  expect(invitation.subject).toBe('Complete your Lilland Salon customer account');
  expect(invitation.text).toContain('Your Lilland Salon appointment is saved.');
  expect(invitation.text).toContain('choose your password');
  expect(invitation.text).toContain('booking will then be linked');
  expect(invitation.link).toContain('/auth/v1/verify');

  await page.goto(invitation.link);
  await expect(page).toHaveURL(/\/complete-account\?guestBooking=1/);
  await expect(page.getByText(/Your email is verified/)).toBeVisible();
  await expect(page.getByLabel('Create password')).toBeVisible();
  await expect(page.getByLabel('Confirm password')).toBeVisible();

  const { data: stillPending } = await admin.from('appointments')
    .select('customer_id,guest_email').eq('id', appointmentId).single();
  expect(stillPending?.customer_id, 'verification alone must not claim the appointment before password setup').toBeNull();
  expect(stillPending?.guest_email).toBe(fixture.customerEmail);

  const password = 'E2E-Customer-Password-8391!';
  await page.getByLabel('Create password').fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Finish account setup' }).click();
  await expect(page).toHaveURL(/\/app\/customer\/appointments$/, { timeout: 30_000 });

  const { data: afterVerification } = await admin.auth.admin.getUserById(profile.id);
  expect(afterVerification.user?.email_confirmed_at, 'Supabase Auth must confirm the email').toBeTruthy();

  const anon = createClient(supabaseUrl, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: signedIn, error: signInError } = await anon.auth.signInWithPassword({
    email: fixture.customerEmail,
    password
  });
  expect(signInError, 'new password must authenticate against Supabase Auth').toBeNull();
  expect(signedIn.user?.id).toBe(profile.id);

  const { data: claimedAppointment, error: appointmentError } = await admin.from('appointments')
    .select('id,customer_id,guest_email,guest_name,status').eq('id', appointmentId).single();
  expect(appointmentError).toBeNull();
  expect(claimedAppointment?.customer_id).toBe(profile.id);
  expect(claimedAppointment?.guest_email).toBeNull();
  expect(claimedAppointment?.guest_name).toBeNull();

  const { data: claim, error: claimError } = await admin.from('guest_booking_claims')
    .select('claimed_at,claimed_by').eq('appointment_id', appointmentId).single();
  expect(claimError).toBeNull();
  expect(claim?.claimed_at).toBeTruthy();

  expect(claim?.claimed_by).toBe(profile.id);

  // Turn this real, claimed appointment into a paid test fixture so the same
  // production status RPC can exercise confirmation and cancellation emails.
  const { error: paymentError } = await admin.from('appointments')
    .update({ payment_status: 'paid' }).eq('id', appointmentId);
  expect(paymentError, 'disposable fixture payment update').toBeNull();

  const { error: confirmError } = await admin.rpc('set_appointment_status_for_salon', {
    p_actor: fixture.staffUserId,
    p_salon: fixture.salonId,
    p_id: appointmentId,
    p_status: 'confirmed'
  });
  expect(confirmError, 'staff confirmation RPC').toBeNull();

  const { data: confirmedJobs, error: confirmedJobsError } = await admin.from('notification_delivery_jobs')
    .select('id,notification_id,channel,status,required_delivery')
    .eq('channel', 'email')
    .in('notification_id', await (async () => {
      const rows = await admin.from('notifications').select('id')
        .eq('appointment_id', appointmentId).eq('event_key', 'appointment:' + appointmentId + ':confirmed');
      expect(rows.error).toBeNull();
      return (rows.data || []).map(row => row.id);
    })());
  expect(confirmedJobsError).toBeNull();
  expect(confirmedJobs).toHaveLength(1);
  expect(confirmedJobs?.[0]?.required_delivery).toBe(true);

  // Replaying the same event key cannot create a second notification/job.
  const { data: confirmedNotification } = await admin.from('notifications')
    .select('id,user_id,salon_id,title,body,appointment_id,event_key,email_required')
    .eq('event_key', 'appointment:' + appointmentId + ':confirmed').single();
  expect(confirmedNotification?.email_required).toBe(true);
  const duplicate = await admin.from('notifications').insert({
    user_id: profile.id,
    salon_id: fixture.salonId,
    title: confirmedNotification!.title,
    body: confirmedNotification!.body,
    appointment_id: appointmentId,
    event_key: confirmedNotification!.event_key,
    email_required: true,
    event_class: 'transactional'
  });
  expect(duplicate.error).not.toBeNull();

  const { error: cancelError } = await admin.rpc('set_appointment_status_with_reason_for_salon', {
    p_actor: fixture.staffUserId,
    p_salon: fixture.salonId,
    p_id: appointmentId,
    p_status: 'cancelled',
    p_reason: 'Stylist unavailable for the selected time.'
  });
  expect(cancelError, 'staff cancellation RPC').toBeNull();

  const { data: cancelledNotification, error: cancelledNotificationError } = await admin.from('notifications')
    .select('id,title,body,appointment_id,event_key,email_required')
    .eq('event_key', 'appointment:' + appointmentId + ':cancelled').single();
  expect(cancelledNotificationError).toBeNull();
  expect(cancelledNotification?.body).toContain('Stylist unavailable for the selected time.');
  expect(cancelledNotification?.email_required).toBe(true);

  // Dispatch through the real API route, with its test-only transport wired to
  // loopback Mailpit. A second dispatch is a replay and must not send duplicates.
  const dispatch = async () => page.request.post('/api/v1/notifications/dispatch', {
    headers: { Authorization: 'Bearer e2e-notification-dispatch-secret' }
  });
  const firstDispatch = await dispatch();
  expect(firstDispatch.status()).toBe(200);
  const firstPayload = await firstDispatch.json();
  expect(firstPayload.data.sent).toBeGreaterThanOrEqual(2);
  const secondDispatch = await dispatch();
  expect(secondDispatch.status()).toBe(200);
  const secondPayload = await secondDispatch.json();
  expect(secondPayload.data.sent).toBe(0);

  const mailpitUrl = process.env.E2E_MAILPIT_URL || 'http://127.0.0.1:8025';
  const messagesResponse = await fetch(new URL('/api/v1/messages?start=0&limit=100', mailpitUrl));
  expect(messagesResponse.ok).toBe(true);
  const delivered = await messagesResponse.json();
  const appointmentEmails = (delivered.messages || []).filter((message: any) =>
    (message.To || []).some((recipient: any) =>
      String(recipient.Address ?? recipient).toLowerCase() === fixture.customerEmail.toLowerCase()
    ) && ['Appointment confirmed', 'Appointment cancelled'].includes(String(message.Subject))
  );
  expect(appointmentEmails.filter((message: any) => message.Subject === 'Appointment confirmed')).toHaveLength(1);
  expect(appointmentEmails.filter((message: any) => message.Subject === 'Appointment cancelled')).toHaveLength(1);

  const detail = await Promise.all(appointmentEmails.map(async (message: any) => {
    const response = await fetch(new URL('/api/v1/message/' + encodeURIComponent(message.ID), mailpitUrl));
    expect(response.ok).toBe(true);
    return response.json();
  }));
  const cancellationMail = detail.find((message: any) => message.Subject === 'Appointment cancelled');

  expect(String(cancellationMail?.Text || '')).toContain('Stylist unavailable for the selected time.');

  // Exercise the dispatcher's persisted retry path: the first local transport
  // attempt intentionally fails once, the job is rescheduled, then recovery
  // delivers exactly one message with the same provider idempotency key.
  const retrySubject = 'E2E-RETRY-ONCE:' + appointmentId;
  const { data: retryNotification, error: retryInsertError } = await admin.from('notifications')
    .insert({
      user_id: profile.id,
      salon_id: fixture.salonId,
      title: retrySubject,
      body: 'This is a deterministic retry recovery acceptance test.',
      event_class: 'transactional',
      email_required: true,
      appointment_id: appointmentId,
      event_key: 'e2e-retry:' + appointmentId
    }).select('id').single();
  expect(retryInsertError).toBeNull();
  expect(retryNotification?.id).toBeTruthy();

  const retryFirst = await dispatch();
  expect(retryFirst.status()).toBe(200);
  const { data: retryJob, error: retryJobError } = await admin.from('notification_delivery_jobs')
    .select('id,status,attempts,next_attempt_at,required_delivery')
    .eq('notification_id', retryNotification!.id).eq('channel', 'email').single();
  expect(retryJobError).toBeNull();
  expect(retryJob?.status).toBe('queued');
  expect(retryJob?.attempts).toBe(1);
  expect(retryJob?.required_delivery).toBe(true);

  const { error: makeRetryDueError } = await admin.from('notification_delivery_jobs')
    .update({ next_attempt_at: new Date(Date.now() - 1000).toISOString() })
    .eq('id', retryJob!.id);
  expect(makeRetryDueError).toBeNull();

  const retrySecond = await dispatch();
  expect(retrySecond.status()).toBe(200);
  const { data: recoveredJob, error: recoveredJobError } = await admin.from('notification_delivery_jobs')
    .select('status,attempts').eq('id', retryJob!.id).single();
  expect(recoveredJobError).toBeNull();
  expect(recoveredJob?.status).toBe('sent');
  expect(recoveredJob?.attempts).toBe(2);

  const retryMessagesResponse = await fetch(new URL('/api/v1/messages?start=0&limit=100', mailpitUrl));
  expect(retryMessagesResponse.ok).toBe(true);
  const retryListing = await retryMessagesResponse.json();
  expect((retryListing.messages || []).filter((message: any) => message.Subject === retrySubject)).toHaveLength(1);

  const retryReplay = await dispatch();
  expect(retryReplay.status()).toBe(200);
  const { data: replayedJob } = await admin.from('notification_delivery_jobs')
    .select('status,attempts').eq('id', retryJob!.id).single();
  expect(replayedJob?.status).toBe('sent');
  expect(replayedJob?.attempts).toBe(2);

  const webhookEventId = 'e2e-webhook-' + appointmentId;
  const webhookEmailId = 'e2e-provider-email-' + appointmentId;
  const firstWebhook = await admin.rpc('process_resend_webhook_event', {
    p_event_id: webhookEventId,
    p_event_type: 'email.delivered',
    p_email_id: webhookEmailId,
    p_email: fixture.customerEmail,
    p_bounce_type: null
  });
  expect(firstWebhook.error).toBeNull();
  expect(firstWebhook.data).toBe(true);
  const replayedWebhook = await admin.rpc('process_resend_webhook_event', {
    p_event_id: webhookEventId,
    p_event_type: 'email.delivered',
    p_email_id: webhookEmailId,
    p_email: fixture.customerEmail,
    p_bounce_type: null
  });
  expect(replayedWebhook.error).toBeNull();
  expect(replayedWebhook.data).toBe(false);
  const { data: webhookRows, error: webhookRowsError } = await admin.from('resend_webhook_events')
    .select('event_id').eq('event_id', webhookEventId);
  expect(webhookRowsError).toBeNull();
  expect(webhookRows).toHaveLength(1);
});
