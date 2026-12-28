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
  owner: { id: '00000000-0000-4000-8000-000000000003', suspended_at: null as string | null, deleted_at: null as string | null },
  account: { id: '00000000-0000-4000-8000-000000000002', provider_type: 'independent', status: 'active' }
}));

vi.mock('@/lib/supabase/admin', () => ({
  admin: vi.fn(() => ({
    from: mocks.from,
    storage: { from: mocks.storageFrom }
  }))
}));

import { GET } from '../app/api/marketplace/portfolio/[id]/route';

function configure({ owner = mocks.owner } = {}) {
  mocks.from.mockImplementation((table: string) => {
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      is: () => chain,
      maybeSingle: async () => ({
        data: table === 'professional_portfolio_items' ? mocks.item
          : table === 'professional_profiles' ? mocks.profile
            : table === 'profiles' ? (owner.suspended_at || owner.deleted_at ? null : owner)
              : mocks.account,
        error: null
      }),
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve({ count: 1 }).then(resolve, reject)
    };
    return chain;
  });
  mocks.storageFrom.mockImplementation((bucket: string) => {
    expect(bucket).toBe('professional-portfolio');
    return { createSignedUrl: mocks.createSignedUrl };
  });
  mocks.createSignedUrl.mockResolvedValue({
    data: { signedUrl: 'https://storage.example/signed-portfolio-image' },
    error: null
  });
}

describe('public Marketplace portfolio media endpoint', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    configure();
  });

  it('signs approved public media for an active independent provider', async () => {
    const response = await GET(new Request('http://localhost'), {
      params: Promise.resolve({ id: mocks.item.id })
    });
    expect(response.status).toBe(302);
    expect(mocks.createSignedUrl).toHaveBeenCalledWith(mocks.item.media_path, 300);
  });

  it('does not sign media when the provider owner is globally suspended or deleted', async () => {
    configure({ owner: { ...mocks.owner, suspended_at: '2026-12-23T10:00:00Z' } });
    const suspended = await GET(new Request('http://localhost'), {
      params: Promise.resolve({ id: mocks.item.id })
    });
    expect(suspended.status).toBe(404);

    configure({ owner: { ...mocks.owner, deleted_at: '2026-12-23T10:00:00Z' } });
    const deleted = await GET(new Request('http://localhost'), {
      params: Promise.resolve({ id: mocks.item.id })
    });
    expect(deleted.status).toBe(404);
    expect(mocks.createSignedUrl).not.toHaveBeenCalled();
  });
});
