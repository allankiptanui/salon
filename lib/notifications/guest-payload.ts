import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export type GuestNotificationPayload = { to: string; title: string; body: string };

function encryptionKey() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error('SUPABASE_SERVICE_ROLE_KEY is required to encrypt guest notification payloads.');
  return createHash('sha256').update(secret).digest();
}

export function encryptGuestNotificationPayload(payload: GuestNotificationPayload) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64')
  };
}

export function decryptGuestNotificationPayload(input: { ciphertext: string; iv: string; tag: string }): GuestNotificationPayload {
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(input.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(input.tag, 'base64'));
  const clear = Buffer.concat([
    decipher.update(Buffer.from(input.ciphertext, 'base64')),
    decipher.final()
  ]).toString('utf8');
  const value = JSON.parse(clear) as GuestNotificationPayload;
  if (!value || typeof value.to !== 'string' || typeof value.title !== 'string' || typeof value.body !== 'string') {
    throw new Error('Invalid guest notification payload.');
  }
  return value;
}
