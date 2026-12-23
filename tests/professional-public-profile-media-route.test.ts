import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  createSignedUrl: vi.fn(),
  storageFrom: vi.fn(),
  profile: {
    id: '00000000-0000-4000-8000-000000000001',
    user_id: '00000000-0000-4000-8000-000000000003',
    provider_account_id: '00000000-0000-4000-8000-000000000002',
    avatar_path: '00000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001/avatar.webp',
    cover_path: '00000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001/cover.jpg',
    publication_status: 'published',
    discoverable: true
  },
  account: { id: '00000000-0000-4000-8000-000000000002', provider_type: 'independent', status: 'active' },
  owner: { id: '00000000-0000-4000-8000-000000000003', suspended_at: null as string | null, deleted_at: null as string | null }
}));

vi.mock('@/lib/supabase/admin', () => ({
  admin: vi.fn(() => ({
    from: mocks.from,
    storage: { from: mocks.storageFrom }
  }))
}));

import { GET } from '../app/api/marketplace/professionals/[id]/media/[kind]/route';

const id = mocks.profile.id;
const providerId = mocks.profile.provider_account_id;

function context(kind = 'avatar') {
  return { params: Promise.resolve({ id, kind }) };
}

function configure({ profile = mocks.profile, account = mocks.account, owner = mocks.owner, count = 1 } = {}) {
  mocks.from.mockImplementation((table: string) => {
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: async () => ({ data: table === 'professional_profiles' ? profile : table === 'profiles' ? owner : account, error: null }),
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve({ count }).then(resolve, reject)
    };
    return chain;
  });
  mocks.storageFrom.mockImplementation((bucket: string) => { expect(bucket).toBe('professional-portfolio'); return { createSignedUrl: mocks.createSignedUrl }; });
  mocks.createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://storage.example/signed-image' }, error: null });
}

describe('public professional profile media endpoint', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    configure();
  });

  it('rejects malformed profile IDs and unsupported media kinds', async () => {
    const badId = await GET(new Request('http://localhost'), { params: Promise.resolve({ id: 'bad', kind: 'avatar' }) });
    const badKind = await GET(new Request('http://localhost'), context('verification'));
    expect(badId.status).toBe(404);
    expect(badKind.status).toBe(404);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('returns not found for unpublished profiles', async () => {
    configure({ profile: { ...mocks.profile, publication_status: 'pending_review' } });
    const response = await GET(new Request('http://localhost'), context());
    expect(response.status).toBe(404);
    expect(mocks.createSignedUrl).not.toHaveBeenCalled();
  });

  it('returns not found for suspended providers or profiles without a published service', async () => {
    configure({ account: { ...mocks.account, status: 'suspended' } });
    const suspended = await GET(new Request('http://localhost'), context());
    expect(suspended.status).toBe(404);

    configure({ count: 0 });
    const noService = await GET(new Request('http://localhost'), context());
    expect(noService.status).toBe(404);
    expect(mocks.createSignedUrl).not.toHaveBeenCalled();
  });

  it('hides profile media when the linked platform account is globally suspended or deleted', async () => {
    configure({ owner: { ...mocks.owner, suspended_at: '2026-12-23T10:00:00Z' } });
    const suspended = await GET(new Request('http://localhost'), context());
    expect(suspended.status).toBe(404);

    configure({ owner: { ...mocks.owner, deleted_at: '2026-12-23T10:00:00Z' } });
    const deleted = await GET(new Request('http://localhost'), context());
    expect(deleted.status).toBe(404);
    expect(mocks.createSignedUrl).not.toHaveBeenCalled();
  });

  it('signs only an image inside the matching provider/profile folder', async () => {
    const response = await GET(new Request('http://localhost'), context());
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://storage.example/signed-image');
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(mocks.createSignedUrl).toHaveBeenCalledWith(mocks.profile.avatar_path, 300);
  });

  it('does not sign paths outside the profile folder or non-image files', async () => {
    configure({ profile: { ...mocks.profile, avatar_path: `${providerId}/another-profile/private.pdf` } });
    const response = await GET(new Request('http://localhost'), context());
    expect(response.status).toBe(404);
    expect(mocks.createSignedUrl).not.toHaveBeenCalled();
  });

  it('uses only the private portfolio bucket and never the verification bucket', async () => {
    const response = await GET(new Request('http://localhost'), context());
    expect(response.status).toBe(302);
    expect(mocks.storageFrom).toHaveBeenCalledWith('professional-portfolio');
    expect(mocks.storageFrom).not.toHaveBeenCalledWith('professional-verification');
  });
});
