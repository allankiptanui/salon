import { describe, it, expect } from 'vitest';
import { sniffImage, isSafePath, newPath, mediaUrl, isTarget, MAX_IMAGE_BYTES } from '@/lib/media';
import { duration, kes, initials } from '@/lib/salon/format';
import { can } from '@/lib/permissions';
import { settingsBody, galleryPatch } from '@/lib/salon-schemas';

const bytes = (...n: number[]) => new Uint8Array(n);
const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50, 0]);

describe('image upload rules', () => {
  it('recognises jpeg, png and webp from the bytes, not the name', () => {
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))?.ext).toBe('jpg');
    expect(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))?.mime).toBe('image/png');
    expect(sniffImage(webp)?.mime).toBe('image/webp');
  });
  it('rejects scripts, svg, gif, pdf, empty and truncated files', () => {
    const t = (s: string) => new TextEncoder().encode(s);
    expect(sniffImage(t('<svg onload=alert(1)>'))).toBe(null);
    expect(sniffImage(t('<?php echo 1; ?>'))).toBe(null);
    expect(sniffImage(t('GIF89a....'))).toBe(null);
    expect(sniffImage(t('%PDF-1.7'))).toBe(null);
    expect(sniffImage(bytes())).toBe(null);
    expect(sniffImage(bytes(0xff, 0xd8))).toBe(null);
    expect(sniffImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]))).toBe(null);
  });
  it('limit is 5 MB', () => { expect(MAX_IMAGE_BYTES).toBe(5 * 1024 * 1024); });
  it('builds safe storage paths and refuses unsafe ones', () => {
    const p = newPath('service', '11111111-1111-4111-8111-111111111111', 'webp', 'abc-123');
    expect(p).toBe('services/11111111-1111-4111-8111-111111111111/abc-123.webp');
    expect(newPath('gallery', null, 'jpg', 'u1')).toBe('gallery/u1.jpg');
    expect(isSafePath(p)).toBe(true);
    for (const bad of ['../secrets.jpg', 'gallery/../x.jpg', '/etc/passwd', 'other/x.jpg', 'gallery/x.svg', 'gallery/x.jpg?x=1', '', null, 5]) expect(isSafePath(bad)).toBe(false);
  });
  it('mediaUrl only returns urls for safe paths', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://abc.supabase.co/';
    expect(mediaUrl('gallery/u1.jpg')).toBe('https://abc.supabase.co/storage/v1/object/public/salon-media/gallery/u1.jpg');
    expect(mediaUrl('../x.jpg')).toBe(null); expect(mediaUrl(null)).toBe(null);
  });
  it('targets', () => { expect(isTarget('gallery') && isTarget('staff') && isTarget('service')).toBe(true); expect(isTarget('profiles')).toBe(false); });
});

describe('formatting', () => {
  it('formats money, durations and initials', () => {
    expect(kes(2500).includes('2,500')).toBe(true);
    expect(duration(45)).toBe('45 min'); expect(duration(60)).toBe('1 h'); expect(duration(90)).toBe('1 h 30 min');
    expect(initials('Faith Wanjiru Kamau')).toBe('FW'); expect(initials('')).toBe('?');
  });
});

describe('permissions and schemas', () => {
  it('only managers and admins manage media', () => {
    expect(can('manager', 'media:manage')).toBe(true); expect(can('admin', 'media:manage')).toBe(true);
    expect(can('staff', 'media:manage')).toBe(false); expect(can('customer', 'media:manage')).toBe(false);
  });
  it('settings accept opening hours (optional, max 200)', () => {
    const base = { salon_name: 'A', salon_phone: '', salon_address: '', lead_minutes: 60, cancel_hours: 2 };
    expect(settingsBody.safeParse(base).success).toBe(true);
    expect(settingsBody.safeParse({ ...base, opening_hours: 'Mon-Sat 8-19' }).success).toBe(true);
    expect(settingsBody.safeParse({ ...base, opening_hours: 'x'.repeat(201) }).success).toBe(false);
  });
  it('gallery descriptions are capped', () => {
    expect(galleryPatch.safeParse({ alt: 'ok' }).success).toBe(true);
    expect(galleryPatch.safeParse({ alt: 'x'.repeat(161) }).success).toBe(false);
  });
});
