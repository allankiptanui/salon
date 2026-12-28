import { test, expect } from '@playwright/test';

test.describe('anonymous marketplace and route protection', () => {
  test('public marketplace renders without an authenticated session', async ({ page }) => {
    const response = await page.goto('/marketplace', { waitUntil: 'domcontentloaded' });

    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Find your next favourite stylist.' })).toBeVisible();
    await expect(page.locator('main')).toBeVisible();
  });

  for (const route of ['/provider/setup', '/provider/bookings', '/provider/billing']) {
    test(`anonymous visitor is redirected from ${route} to login with a return path`, async ({ page }) => {
      const response = await page.goto(route, { waitUntil: 'domcontentloaded' });

      expect(response?.status()).toBe(200);
      await expect(page).toHaveURL(/\/login\?/);
      const current = new URL(page.url());
      expect(current.pathname).toBe('/login');
      expect(current.searchParams.get('next')).toBe(route);
      await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
    });
  }

  test('anonymous visitor is redirected from salon app routes by middleware', async ({ page }) => {
    const response = await page.goto('/app/notifications', { waitUntil: 'domcontentloaded' });

    expect(response?.status()).toBe(200);
    const current = new URL(page.url());
    expect(current.pathname).toBe('/login');
    expect(current.searchParams.get('next')).toBe('/app/notifications');
    await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
  });
});
