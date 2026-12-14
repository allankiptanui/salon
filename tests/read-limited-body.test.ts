import { describe, expect, it } from 'vitest';
import { readRequestBodyLimited } from '../lib/notifications/read-limited-body';

describe('readRequestBodyLimited', () => {
  it('reads a body within the byte limit', async () => {
    const request = new Request('https://example.test/webhook', { method: 'POST', body: 'hello' });
    await expect(readRequestBodyLimited(request, 5)).resolves.toEqual({ ok: true, body: 'hello' });
  });

  it('rejects an oversized Content-Length before reading', async () => {
    const request = new Request('https://example.test/webhook', {
      method: 'POST',
      headers: { 'content-length': '6' },
      body: '123456',
    });
    await expect(readRequestBodyLimited(request, 5)).resolves.toEqual({ ok: false, reason: 'too_large' });
  });

  it('enforces the limit when Content-Length is absent or understated', async () => {
    const request = new Request('https://example.test/webhook', { method: 'POST', body: '123456' });
    await expect(readRequestBodyLimited(request, 5)).resolves.toEqual({ ok: false, reason: 'too_large' });
  });

  it('rejects invalid UTF-8 instead of silently replacing bytes', async () => {
    const request = new Request('https://example.test/webhook', {
      method: 'POST',
      body: new Uint8Array([0xc3, 0x28]),
    });
    await expect(readRequestBodyLimited(request, 5)).resolves.toEqual({ ok: false, reason: 'invalid_encoding' });
  });
});
