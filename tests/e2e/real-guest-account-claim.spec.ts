import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { readFile } from 'node:fs/promises';

const fixture = JSON.parse(await readFile(process.env.E2E_FIXTURE_PATH || '/tmp/lilland-e2e-fixture.json', 'utf8'));
const supabaseUrl = process.env.E2E_SUPABASE_URL!;
const serviceRole = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY!;
const publishableKey = process.env.E2E_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(supabaseUrl, serviceRole, { auth: { persistSession: false, autoRefreshToken: false } });
const mailpit = process.env.E2E_MAILPIT_URL || 'http://127.0.0.1:8025';

async function verificationLink(email: string): Promise<string | null> {
  const response = await fetch(new URL('/api/v1/messages?start=0&limit=100', mailpit));
  if (!response.ok) throw new Error('Mailpit message listing failed: ' + response.status);
  const listing = await response.json();
  const message = (listing.messages || []).find((item: any) =>
    (item.To || []).some((recipient: any) => recipient.Address?.toLowerCase() === email.toLowerCase())
  );
  if (!message?.ID) return null;
  const detailResponse = await fetch(new URL('/api/v1/message/' + encodeURIComponent(message.ID), mailpit));
  if (!detailResponse.ok) throw new Error('Mailpit message read failed: ' + detailResponse.status);
  const detail = await detailResponse.json();
  const body = String(detail.Text || '') + '\n' + String(detail.HTML || '');
  const match = body.match(/https?:\\/\\/[^\\s"'<>]+/);
  return match?.[0]?.replace(/&amp;/g, '&') ?? null;
}

test('real guest booking email verification, password setup and atomic appointment claim @real-e2e', async ({ page }) => {
  const booking = await page.request.post('/api/v1/public/booking', {
    headers: { 'Idempotency-Key': fixture.idempotencyKey },
    data: {
      branchId: fixture.branchId, serviceId: fixture.serviceId, staffId: fixture.staffId,
      startsAt: fixture.startsAt, fullName: 'E2E Guest Customer', email: fixture.customerEmail,
      phone: '', recipientAge: 28, recipientName: 'E2E Guest Customer', notes: 'Automated real integration test',
      acceptedPolicyVersionIds: fixture.policyIds, marketingConsent: false
    }
  });
  expect(booking.status(), await booking.text()).toBe(201);
  const bookingBody = await booking.json();
  const appointmentId = bookingBody.data.id as string;
  const claimCookie = (await page.context().cookies()).find(cookie => cookie.name === 'lilland_guest_claim');
  expect(claimCookie?.httpOnly).toBe(true);
  expect(claimCookie?.value).toBeTruthy();

  await page.goto('/signup?guestBooking=1');
  await expect(page.getByRole('heading', { name: 'Create your account.' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue(fixture.customerEmail);
  await expect(page.getByLabel('Email')).toHaveAttribute('readonly', '');
  await page.getByLabel('Full name').fill('E2E Guest Customer');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('status')).toContainText('verification email has been sent');

  const { data: usersBeforeVerification } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const unverified = usersBeforeVerification.users.find(user => user.email?.toLowerCase() === fixture.customerEmail.toLowerCase());
  expect(unverified, 'signup must create the customer account').toBeTruthy();
  expect(unverified?.email_confirmed_at, 'account must remain unverified before opening the email').toBeFalsy();

  let actionLink: string | null = null;
  await expect.poll(async () => {
    actionLink = await verificationLink(fixture.customerEmail);
    return Boolean(actionLink);
  }, { timeout: 20_000, message: 'Verification email should arrive in Mailpit' }).toBe(true);
  expect(actionLink).toContain('/auth/v1/verify');

  await page.goto(actionLink!);
  await expect(page).toHaveURL(/\/complete-account\?guestBooking=1/);
  await expect(page.getByText(/Your email is verified/)).toBeVisible();
  await expect(page.getByLabel('Create password')).toBeVisible();
  await page.getByLabel('Create password').fill('E2E-Customer-Password-8391!');
  await page.getByLabel('Confirm password').fill('E2E-Customer-Password-8391!');
  await page.getByRole('button', { name: 'Finish account setup' }).click();
  await expect(page).toHaveURL(/\/app\/customer\/appointments$/);

  const { data: usersAfterVerification } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const verified = usersAfterVerification.users.find(user => user.email?.toLowerCase() === fixture.customerEmail.toLowerCase());
  expect(verified?.email_confirmed_at, 'email must be confirmed by Supabase Auth').toBeTruthy();
  const { data: appointment, error: appointmentError } = await admin.from('appointments')
    .select('id,customer_id,guest_email,guest_name,status').eq('id', appointmentId).single();
  expect(appointmentError).toBeNull();
  expect(appointment?.customer_id).toBe(verified?.id);
  expect(appointment?.guest_email).toBeNull();
  expect(appointment?.guest_name).toBeNull();
  const { data: claim, error: claimError } = await admin.from('guest_booking_claims')
    .select('claimed_at,claimed_by').eq('appointment_id', appointmentId).single();
  expect(claimError).toBeNull();
  expect(claim?.claimed_at).toBeTruthy();
  expect(claim?.claimed_by).toBe(verified?.id);

  const anon = createClient(supabaseUrl, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: signedIn, error: signInError } = await anon.auth.signInWithPassword({
    email: fixture.customerEmail, password: 'E2E-Customer-Password-8391!'
  });
  expect(signInError).toBeNull();
  expect(signedIn.user?.id).toBe(verified?.id);
});
