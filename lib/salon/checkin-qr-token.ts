import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

function key() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error('supabase_not_configured');
  return createHash('sha256').update('lilland-branch-checkin-qr:v1:').update(secret).digest();
}

export function encryptCheckinQrToken(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return {
    tokenCiphertext: ciphertext.toString('base64'),
    tokenIv: iv.toString('base64'),
    tokenTag: cipher.getAuthTag().toString('base64')
  };
}

export function decryptCheckinQrToken(input: { token_ciphertext: string; token_iv: string; token_tag: string }) {
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(input.token_iv, 'base64'));
  decipher.setAuthTag(Buffer.from(input.token_tag, 'base64'));
  const token = Buffer.concat([
    decipher.update(Buffer.from(input.token_ciphertext, 'base64')),
    decipher.final()
  ]).toString('utf8');
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) throw new Error('invalid_qr_token_ciphertext');
  return token;
}
