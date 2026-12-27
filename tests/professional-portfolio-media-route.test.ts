import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  storageFrom: vi.fn(),
  createSignedUrl: vi.fn(),
  item: {
    id: '00000000-0000-4000-8000-000000000010',
    provider_account_id: '00000000-0000-4000-8000-000000000002',
    professional_profile_id: '00000000-0000-4000-8000-000000000001',
    media_path: '00000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001/work.webp',
    media_kind: 'image',
    visibility: 'public',
    moderation_status: 'approved',
    consent_confirmed: true
  },
  profile: {
    id: '00000000-0000-4000-8000-000000000001',
    user_id: '00000000-0000-4000-8000-000000000003',
    provider_account_id: '00000000-0000-4000-8000-000000000002',
    publication_status: 'published',
    discoverable: true
  },
  account: { id: '00000000-0000-4000-8000-000000000002', provider_type: 'independent', status: 'active' }
}));

vi.mock('@/lib/supabase/admin', () => ({
  admin: () => ({ from: mocks.from, storage: { from: mocks.storageFrom } })
}));

import { GET } from '../app/api/marketplace/portfolio/[id]/route';

const id = mocks.item.id;
const context = { params: Promise.resolve({ id }) };

function configure({ item = mocks.item, profile = mocks.profile, account = mocks.account, owner = true, count = 1 } = {}) {
  mocks.from.mockImplementation((table: string) => {
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      is: () => chain,
      maybeSingle: async () => ({
        data: table === 'professional_portfolio_items' ? item
          : table === 'professional_profiles' ? profile
          : table === 'provider_accounts' ? account
          : owner ? { id: mocks.profile.user_id } : null,
        error: null
      }),
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve({ count, error: null }).then(resolve, reject)
    };
    return chain;
  });
  mocks.storageFrom.mockImplementation((bucket: string) => {
    expect(bucket).toBe('professional-portfolio');
    return { createSignedUrl: mocks.createSignedUrl };
  });
  mocks.createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://storage.example/signed-media' }, error: null });
}

describe('public professional portfolio media endpoint', () => {
  beforeEach(() => { vi.clearAllMocks(); configure(); });

  it('returns not found for malformed IDs', async () => {
    const response = await GET(new Request('http://localhost'), { params: Promise.resolve({ id: 'bad' }) });
    expect(response.status).toBe(404);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('signs approved, consented public media for an eligible published provider', async () => {
    const response = await GET(new Request('http://localhost'), context);
    expect(response.status).toBe(302);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(mocks.createSignedUrl).toHaveBeenCalledWith(mocks.item.media_path, 300);
  });

  it.each([
    ['private visibility', { item: { ...mocks.item, visibility: 'private' } }],
    ['pending moderation', { item: { ...mocks.item, moderation_status: 'pending' } }],
    ['missing consent', { item: { ...mocks.item, consent_confirmed: false } }],
    ['unpublished profile', { profile: { ...mocks.profile, publication_status: 'draft' } }],
    ['undiscoverable profile', { profile: { ...mocks.profile, discoverable: false } }],
    ['inactive provider', { account: { ...mocks.account, status: 'suspended' } }],
    ['inactive owner', { owner: false }],
    ['no active published service', { count: 0 }]
  ])('does not sign media for %s', async (_label, options) => {
    configure(options as any);
    const response = await GET(new Request('http://localhost'), context);
    expect(response.status).toBe(404);
    expect(mocks.createSignedUrl).not.toHaveBeenCalled();
  });

  it('rejects media paths outside the exact provider/profile prefix', async () => {
    configure({ item: { ...mocks.item, media_path: 'other-provider/private/secret.webp' } });
    const response = await GET(new Request('http://localhost'), context);
    expect(response.status).toBe(404);
    expect(mocks.createSignedUrl).not.toHaveBeenCalled();
  });

  it('rejects path traversal and media-kind/extension mismatches', async () => {
    configure({ item: { ...mocks.item, media_path: `${mocks.item.provider_account_id}/${mocks.item.professional_profile_id}/../secret.webp` } });
    const traversal = await GET(new Request('http://localhost'), context);
    expect(traversal.status).toBe(404);
    expect(mocks.createSignedUrl).not.toHaveBeenCalled();

    configure({ item: { ...mocks.item, media_kind: 'video' } });
    const mismatch = await GET(new Request('http://localhost'), context);
    expect(mismatch.status).toBe(404);
    expect(mocks.createSignedUrl).not.toHaveBeenCalled();
  });
});
