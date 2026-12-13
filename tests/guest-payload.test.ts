import { afterEach, describe, expect, it } from 'vitest';
import { decryptGuestNotificationPayload, encryptGuestNotificationPayload } from '../lib/notifications/guest-payload';

const original = process.env.GUEST_NOTIFICATION_ENCRYPTION_KEY;
afterEach(() => {
  if (original === undefined) delete process.env.GUEST_NOTIFICATION_ENCRYPTION_KEY;
  else process.env.GUEST_NOTIFICATION_ENCRYPTION_KEY = original;
});

describe('guest notification payload encryption', () => {
  it('encrypts and decrypts the delivery payload', () => {
    process.env.GUEST_NOTIFICATION_ENCRYPTION_KEY = 'test-only-secret-for-guest-notification';
    const payload = { to: '+254712345678', title: 'Booking offer', body: 'Continue securely.' };
    const encrypted = encryptGuestNotificationPayload(payload);
    expect(encrypted.ciphertext).not.toContain(payload.to);
    expect(decryptGuestNotificationPayload(encrypted)).toEqual(payload);
  });

  it('rejects a modified ciphertext', () => {
    process.env.GUEST_NOTIFICATION_ENCRYPTION_KEY = 'test-only-secret-for-guest-notification';
    const encrypted = encryptGuestNotificationPayload({ to: 'test@example.com', title: 'Offer', body: 'Link' });
    expect(() => decryptGuestNotificationPayload({ ...encrypted, ciphertext: encrypted.ciphertext.slice(0, -4) + 'AAAA' })).toThrow();
  });

  it('rejects decryption under a different server key', () => {
    process.env.GUEST_NOTIFICATION_ENCRYPTION_KEY = 'first-key-for-guest-notification-encryption';
    const encrypted = encryptGuestNotificationPayload({ to: '0712345678', title: 'Offer', body: 'Link' });
    process.env.GUEST_NOTIFICATION_ENCRYPTION_KEY = 'second-key-for-guest-notification-encryption';
    expect(() => decryptGuestNotificationPayload(encrypted)).toThrow();
  });
});
