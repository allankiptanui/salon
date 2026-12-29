import { expect, test, type Page } from '@playwright/test';

const guestEmail = 'guest.customer@example.test';
const claimToken = 'a'.repeat(64);
const bookingId = '12345678-1234-4234-8234-123456789012';

async function mockGuestStatus(page: Page, required: () => boolean, authenticated: () => boolean = () => false) {
  await page.route('**/api/v1/public/guest-booking/status', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: required() ? { required: true, email: guestEmail } : { required: false } })
    })
  );
  await page.route('**/auth/v1/user', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(authenticated() ? {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        aud: 'authenticated',
        role: 'authenticated',
        email: guestEmail,
        email_confirmed_at: new Date().toISOString(),
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: {}
      } : { user: null })
    })
  );
}

test('guest booking cannot finish without creating an account and verifying its email', async ({ page, context }) => {
  let bookingCreated = false;
  await mockGuestStatus(page, () => bookingCreated);

  await page.route('**/api/v1/public/booking/policies', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: {
        required: [
          { id: 'policy-booking', policy_key: 'booking', version: 1, title: 'Booking terms', content: 'Test booking terms.', effective_from: '2026-01-01' },
          { id: 'policy-cancellation', policy_key: 'cancellations_refunds', version: 1, title: 'Cancellation terms', content: 'Test cancellation terms.', effective_from: '2026-01-01' }
        ],
        marketing: null
      } })
    })
  );
  await page.route('**/api/v1/public/booking/catalog', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: {
        branches: [{ id: 'branch-1', name: 'Lilland Main Branch', address: 'Nairobi', is_primary: true }],
        services: [{ id: 'service-1', name: 'Signature Haircut', description: 'A test service', duration_min: 60, price: 2500, image: null, branch_id: null, staff: [{ id: 'stylist-1', name: 'Amina', photo: null, branchId: 'branch-1' }] }],
        settings: { salonName: 'Lilland Salon', cancelHours: 24, depositPercent: 20, paymentHoldMinutes: 30 }
      } })
    })
  );
  await page.route('**/api/v1/public/booking/quote?**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { price: 2500, categoryLabel: 'Standard' } }) })
  );
  await page.route('**/api/v1/public/booking/slots?**', route => {
    const date = new URL(route.request().url()).searchParams.get('date') ?? '2027-01-15';
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: [date + 'T07:00:00.000Z'] })
    });
  });
  await page.route('**/api/v1/public/booking', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    const payload = route.request().postDataJSON();
    expect(payload.email).toBe(guestEmail);
    expect(payload.acceptedPolicyVersionIds).toEqual(['policy-booking', 'policy-cancellation']);
    await route.fulfill({
      status: 201,
      headers: { 'Set-Cookie': `lilland_guest_claim=${claimToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=172800` },
      contentType: 'application/json',
      body: JSON.stringify({ data: { id: bookingId } })
    });
    bookingCreated = true;
    const claimCookie = (await context.cookies()).find(cookie => cookie.name === 'lilland_guest_claim');
    expect(claimCookie?.httpOnly).toBe(true);
  });
  await page.route('**/api/v1/auth/signup', async route => {
    expect(route.request().method()).toBe('POST');
    const payload = route.request().postDataJSON();
    expect(payload.email).toBe(guestEmail);
    expect(payload.full_name).toBe('Test Guest');
    expect(payload.salonSlug).toBeUndefined();
    expect(payload.password).toBeUndefined();
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ data: { created: true, emailVerificationRequired: true, guestClaimRequired: true } })
    });
  });

  await page.goto('/book');
  await expect(page.getByRole('heading', { name: 'Book Your Appointment' })).toBeVisible();
  await page.getByLabel('1. Select a Service').selectOption('service-1');
  await page.getByLabel('2. Select a Stylist').selectOption('stylist-1');
  await page.getByRole('button', { name: /10:00/ }).click();
  await page.getByLabel('Recipient name').fill('Test Guest');
  await page.getByLabel('Your full name').fill('Test Guest');
  await page.getByLabel('Email address (for your account)').fill(guestEmail);
  await page.getByRole('checkbox').nth(0).check();
  await page.getByRole('checkbox').nth(1).check();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page).toHaveURL(/\/signup\?guestBooking=1/);
  await expect(page.getByText('Appointment is saved', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Create your account.' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue(guestEmail);
  await expect(page.getByLabel('Email')).toHaveAttribute('readonly', '');
  await expect(page.getByLabel('Full name')).toBeVisible();
  await expect(page.getByLabel('Password')).toHaveCount(0);
  await page.getByLabel('Full name').fill('Test Guest');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('status')).toContainText('verification email has been sent');
  await expect(page.getByText(/After verifying your email, you will create your password/)).toBeVisible();
  await expect(page.getByLabel('Password')).toHaveCount(0);
});

test('a verified customer claims the pending guest appointment before navigating to the customer app', async ({ page, context }) => {
  await context.addCookies([{
    name: 'lilland_guest_claim', value: claimToken, url: 'http://127.0.0.1:3000', httpOnly: true, sameSite: 'Lax'
  }]);
  let authenticated = false;
  await mockGuestStatus(page, () => true, () => authenticated);
  const flowEvents: string[] = [];
  let claimCalled = false;
  const jwt = (payload: Record<string, unknown>) =>
    `e30.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.e2e-signature`;
  const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const accessToken = jwt({ sub: userId, aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
  await page.route('**/auth/v1/token?grant_type=password', route => {
    authenticated = true;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: accessToken, token_type: 'bearer', expires_in: 3600, refresh_token: 'e2e-refresh-token',
        user: { id: userId, aud: 'authenticated', role: 'authenticated', email: guestEmail, email_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {} }
      })
    });
  });
  page.on('request', request => {
    const requestUrl = new URL(request.url());
    if (requestUrl.pathname === '/app/customer/appointments') flowEvents.push('customer-app-navigation');
  });
  await page.route('**/api/v1/public/guest-booking/claim', async route => {
    flowEvents.push('claim-request');
    claimCalled = true;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { appointmentId: bookingId, claimed: true } })
    });
  });
  await page.goto('/login?next=%2Fapp%2Fcustomer%2Fappointments');
  await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
  await expect(page.getByText(/Complete account setup to claim and manage it/)).toBeVisible();
  await page.getByLabel('Email').fill(guestEmail);
  await page.getByRole('textbox', { name: 'Password' }).fill('CorrectHorseBattery1!');
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect.poll(() => claimCalled).toBe(true);
  await expect.poll(() => flowEvents.includes('customer-app-navigation')).toBe(true);
  expect(flowEvents.indexOf('claim-request')).toBeLessThan(flowEvents.indexOf('customer-app-navigation'));
});
