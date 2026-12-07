import { afterEach, describe, expect, it } from 'vitest';
import { decryptGuestNotificationPayload, encryptGuestNotificationPayload } from '../lib/notifications/guest-payload';

const original = process.env.SUPABASE_SERVICE_ROLE_KEY;
afterEach(() => {
  if (original === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = original;
});

describe('guest notification payload encryption', () => {
  it('encrypts and decrypts the delivery payload', () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-secret';
    const payload = { to: '+254712345678', title: 'Booking offer', body: 'Continue securely.' };
    const encrypted = encryptGuestNotificationPayload(payload);
    expect(encrypted.ciphertext).not.toContain(payload.to);
    expect(decryptGuestNotificationPayload(encrypted)).toEqual(payload);
  });

  it('rejects a modified ciphertext', () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-secret';
    const encrypted = encryptGuestNotificationPayload({ to: 'test@example.com', title: 'Offer', body: 'Link' });
    expect(() => decryptGuestNotificationPayload({ ...encrypted, ciphertext: encrypted.ciphertext.slice(0, -4) + 'AAAA' })).toThrow();
  });

  it('rejects decryption under a different server key', () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'first-key';
    const encrypted = encryptGuestNotificationPayload({ to: '0712345678', title: 'Offer', body: 'Link' });
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'second-key';
    expect(() => decryptGuestNotificationPayload(encrypted)).toThrow();
  });
});
