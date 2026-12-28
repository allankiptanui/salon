import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  filters: [] as Array<{ method: string; column: string; value: unknown }>,
  tables: new Map<string, unknown>()
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mocks.getUser },
    from: mocks.from,
    storage: { from: vi.fn((bucket: string) => {
      expect(bucket).toBe('professional-portfolio');
      return { upload: mocks.upload, remove: mocks.remove };
    }) }
  }))
}));

import { POST } from '../app/api/v1/professionals/profile-media/route';

const providerId = '00000000-0000-4000-8000-000000000002';
const profileId = '00000000-0000-4000-8000-000000000001';

function makeRequest(file = new File(['image-bytes'], 'portrait.webp', { type: 'image/webp' })) {
  const form = new FormData();
  form.set('provider_account_id', providerId);
  form.set('professional_profile_id', profileId);
  form.set('kind', 'avatar');
  form.set('file', file);
  return new Request('http://localhost/api/v1/professionals/profile-media', { method: 'POST', body: form });
}

function configure({ membership = true, account = true, profile = true, updateMatches = true, previousPath = null }: { membership?: boolean; account?: boolean; profile?: boolean; updateMatches?: boolean; previousPath?: string | null } = {}) {
  mocks.from.mockImplementation((table: string) => {
    let updating = false;
    const chain: any = {
      select: () => chain,
      update: () => { updating = true; return chain; },
      eq: (column: string, value: unknown) => {
        if (updating) mocks.filters.push({ method: 'eq', column, value });
        return chain;
      },
      is: (column: string, value: unknown) => {
        if (updating) mocks.filters.push({ method: 'is', column, value });
        return chain;
      },
      maybeSingle: async () => ({
        data: updating
          ? updateMatches ? { id: profileId } : null
          : table === 'provider_account_memberships'
            ? membership ? { id: 'membership-1' } : null
            : table === 'provider_accounts'
              ? account ? { id: providerId } : null
              : table === 'profiles'
                ? { id: 'professional-1' }
                : profile ? {
                  id: profileId, provider_account_id: providerId,
                  user_id: 'professional-1', avatar_path: previousPath, cover_path: null
                } : null,
        error: null
      }),
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve({ error: null }).then(resolve, reject)
    };
    return chain;
  });
}

describe('professional profile media upload endpoint', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.filters = [];
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'professional-1', email_confirmed_at: '2026-12-19T10:00:00Z' } }, error: null });
    mocks.upload.mockResolvedValue({ error: null });
    mocks.remove.mockResolvedValue({ error: null });
    configure();
  });

  it('requires an authenticated, email-confirmed user', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const response = await POST(makeRequest());
    expect(response.status).toBe(401);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it('requires active owner membership and an active independent provider account', async () => {
    configure({ membership: false });
    const response = await POST(makeRequest());
    expect(response.status).toBe(403);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it('rejects unsupported formats and files larger than the upload limit', async () => {
    const badType = await POST(makeRequest(new File(['x'], 'file.pdf', { type: 'application/pdf' })));
    expect(badType.status).toBe(400);
    const large = new File([new Uint8Array(8 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' });
    const tooLarge = await POST(makeRequest(large));
    expect(tooLarge.status).toBe(400);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it('stores the image under the matching provider/profile folder and updates the selected path', async () => {
    const response = await POST(makeRequest());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toEqual({ kind: 'avatar', updated: true });
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    const [path, file, options] = mocks.upload.mock.calls[0];
    expect(path).toMatch(new RegExp(`^${providerId}/${profileId}/avatar-[0-9a-f-]+\\.webp$`));
    expect(file.type).toBe('image/webp');
    expect(options.upsert).toBe(false);
    expect(mocks.filters).toContainEqual({ method: 'is', column: 'avatar_path', value: null });
  });

  it('uses compare-and-swap when replacing an existing profile image', async () => {
    const previousPath = `${providerId}/${profileId}/avatar-old.webp`;
    configure({ previousPath });
    const response = await POST(makeRequest());
    expect(response.status).toBe(200);
    expect(mocks.filters).toContainEqual({ method: 'eq', column: 'avatar_path', value: previousPath });
    expect(mocks.remove).toHaveBeenCalledWith([previousPath]);
  });

  it('cleans up a losing upload when another request changes the profile image first', async () => {
    configure({ updateMatches: false });
    const response = await POST(makeRequest());
    expect(response.status).toBe(409);
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    const [uploadedPath] = mocks.upload.mock.calls[0];
    expect(mocks.remove).toHaveBeenCalledWith([uploadedPath]);
  });

  it('does not upload for a profile the user does not own', async () => {
    configure({ profile: false });
    const response = await POST(makeRequest());
    expect(response.status).toBe(404);
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});
