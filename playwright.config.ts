import { defineConfig, devices } from '@playwright/test';

const integration = process.env.E2E_TEST_MODE === '1';
const supabaseUrl = process.env.E2E_SUPABASE_URL || 'https://e2e-placeholder.supabase.co';
const publishableKey = process.env.E2E_SUPABASE_PUBLISHABLE_KEY || 'e2e-placeholder-key';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  // A real integration journey is stateful; a retry would reuse the same email and
  // idempotency key after a partial success. Let cleanup run, then rerun the workflow.
  retries: integration ? 0 : (process.env.CI ? 1 : 0),
  reporter: 'list',
  grep: integration ? /@real-e2e/ : undefined,
  grepInvert: integration ? undefined : /@real-e2e/,
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
    ...devices['Desktop Chrome']
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
      SUPABASE_SERVICE_ROLE_KEY: process.env.E2E_SUPABASE_SERVICE_ROLE_KEY || '',
      NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:3000',
      RESEND_API_KEY: 'mailpit-test-only',
      MAILPIT_SMTP_HOST: '127.0.0.1',
      MAILPIT_SMTP_PORT: '1025',
      NOTIFICATION_DISPATCH_SECRET: 'e2e-notification-dispatch-secret',
      RESEND_FROM_EMAIL: 'Lilland E2E <e2e@lilland.test>',
      GUEST_ACCOUNT_EMAIL_TEST_ENDPOINT: process.env.E2E_MAILPIT_URL || '',
      E2E_TEST_MODE: integration ? '1' : ''
    }
  }
});
