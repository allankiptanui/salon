import { qrcode } from 'qrcode-generator/dist/qrcode.mjs';

/**
 * Build a standards-compliant QR code SVG locally. The payload is only encoded
 * into the QR matrix; it is never sent to a remote rendering service.
 */
export function createCheckinQrSvg(checkInUrl: string): string {
  if (!/^https?:\/\//i.test(checkInUrl)) {
    throw new Error('A valid absolute check-in URL is required.');
  }

  const qr = qrcode(0, 'M');
  qr.addData(checkInUrl, 'Byte');
  qr.make();
  return qr.createSvgTag({ cellSize: 8, margin: 4, scalable: true });
}
