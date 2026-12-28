import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const dispatch = readFileSync('app/api/v1/notifications/dispatch/route.ts', 'utf8');

describe('independent notification callback replay isolation', () => {
  it('matches callback events to the provider configured for the delivery channel', () => {
    expect(dispatch).toContain("const expectedProvider=job.channel==='email'?'resend':'twilio';");
    expect(dispatch).toContain(".eq('provider',expectedProvider).eq('provider_reference',providerReference)");
  });
});
