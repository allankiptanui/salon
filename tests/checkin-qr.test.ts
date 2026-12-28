import { describe, expect, it } from 'vitest';
import { createCheckinQrSvg } from '@/lib/salon/checkin-qr';

describe('createCheckinQrSvg', () => {
  it('renders a local SVG QR for an absolute branch check-in URL', () => {
    const url = 'https://salon.example/check-in/AbCdEf0123456789AbCdEf0123456789';
    const svg = createCheckinQrSvg(url);

    expect(svg).toContain('<svg');
    expect(svg).toContain('</svg>');
    expect(svg).not.toContain('api.qrserver.com');
    expect(svg).not.toContain(url);
  });

  it('rejects non-absolute or non-http check-in URLs', () => {
    expect(() => createCheckinQrSvg('/check-in/token')).toThrow('valid absolute check-in URL');
    expect(() => createCheckinQrSvg('javascript:alert(1)')).toThrow('valid absolute check-in URL');
  });
});
