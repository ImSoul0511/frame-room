import { afterEach, describe, expect, it, vi } from 'vitest';
import { envSchema } from '../config/env.js';
import { createCloudCatalog } from './cloud-catalog.js';

const USER = '11111111-1111-4111-8111-111111111111';
const PROFILE = {
  id: USER,
  user_name: 'demo_client',
  display_name: 'Demo Client',
  created_at: '2026-11-19T00:00:00Z',
};
const settings = envSchema.parse({
  SUPABASE_URL: 'https://cloud.example.test',
  SUPABASE_ANON_KEY: 'public-test-key',
  SUPABASE_SERVICE_ROLE_KEY: 'server-test-key',
});
afterEach(() => vi.unstubAllGlobals());

describe('Cloud catalog without a direct Postgres connection', () => {
  it('searches public provider contact emails literally and retains discovery filters', async () => {
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const request = new URL(url);
      const query = request.searchParams;
      expect(new Headers(init.headers).get('apikey')).toBe('public-test-key');
      if (request.pathname.endsWith('/studios') || request.pathname.endsWith('/photographers')) {
        expect(query.get('contact_email')).toBe('ilike.minh\\_lens@example.test');
        expect(query.get('is_hidden')).toBe('eq.false');
        expect(query.get('select')).toBe('id');
        if (request.pathname.endsWith('/studios')) {
          expect(query.get('deleted_at')).toBe('is.null');
          return Response.json([{ id: USER }]);
        }
        return Response.json([]);
      }
      expect(request.pathname).toMatch(/\/rpc\/match_provider_packages$/);
      expect(query.get('id')).toBe(`in.(${USER})`);
      expect(JSON.parse(String(init.body))).toMatchObject({
        wanted_genre: 'portrait',
        keyword: null,
      });
      return Response.json([]);
    });
    vi.stubGlobal('fetch', fetch);
    await expect(
      createCloudCatalog(settings)!.list({
        q: 'Minh_Lens@Example.Test',
        genre: 'portrait',
        page: 1,
        pageSize: 12,
      }),
    ).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('reads public service details, published album previews and active add-ons with anonymous access', async () => {
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const request = new URL(url);
      const query = request.searchParams;
      expect(new Headers(init.headers).get('apikey')).toBe('public-test-key');
      switch (request.pathname.split('/').at(-1)) {
        case 'services':
          expect(query.get('id')).toBe(`eq.${USER}`);
          expect(query.get('is_active')).toBe('eq.true');
          expect(query.get('deleted_at')).toBe('is.null');
          return Response.json([
            {
              id: USER,
              name: 'Portrait session',
              genre: 'portrait',
              owner_type: 'photographer',
              photographer_id: USER,
              studio_id: null,
              price: 1000000,
              duration_minutes: 120,
              is_active: true,
            },
          ]);
        case 'photographers':
          return Response.json([
            { id: USER, display_name: 'Mai', profiles: { user_name: 'demo_client' } },
          ]);
        case 'portfolios':
          expect(query.get('service_portfolios.service_id')).toBe(`eq.${USER}`);
          expect(query.get('photographer_id')).toBe(`eq.${USER}`);
          expect(query.get('status')).toBe('eq.published');
          expect(query.get('deleted_at')).toBe('is.null');
          expect(query.get('portfolio_images.is_hidden')).toBe('eq.false');
          expect(query.get('portfolio_images.limit')).toBe('4');
          return Response.json([
            {
              id: USER,
              title: 'Portraits',
              description: 'Studio work',
              portfolio_images: [
                { id: USER, caption: 'Example', storage_path: 'album/visible.webp' },
              ],
            },
          ]);
        case 'service_add_ons':
          expect(query.get('service_id')).toBe(`eq.${USER}`);
          expect(query.get('is_active')).toBe('eq.true');
          expect(query.get('deleted_at')).toBe('is.null');
          return Response.json([
            {
              id: USER,
              service_id: USER,
              name: 'Retouching',
              price: 240000,
              is_active: true,
              created_at: PROFILE.created_at,
              updated_at: PROFILE.created_at,
            },
          ]);
        default:
          throw new Error(`Unexpected catalog table ${request.pathname}`);
      }
    });
    vi.stubGlobal('fetch', fetch);

    await expect(createCloudCatalog(settings)!.service(USER)).resolves.toMatchObject({
      service: { id: USER, price: 1000000 },
      provider: { id: USER, displayName: 'Mai', userName: 'demo_client' },
      portfolios: [
        { title: 'Portraits', previews: [{ url: expect.stringContaining('album/visible.webp') }] },
      ],
      addOns: [{ name: 'Retouching', price: 240000 }],
    });
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('paginates individual photos and filters tags on the matching photo', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const query = new URL(url);
        expect(new Headers(init.headers).get('apikey')).toBe('public-test-key');
        expect(query.pathname).toContain('/portfolio_images');
        expect(query.searchParams.get('is_hidden')).toBe('eq.false');
        expect(query.searchParams.get('portfolios.status')).toBe('eq.published');
        expect(query.searchParams.get('portfolios.deleted_at')).toBe('is.null');
        expect(query.searchParams.get('matches.tags.slug')).toBe('in.(soft)');
        expect(query.searchParams.get('portfolios.photographer_id')).toBe(`eq.${USER}`);
        expect(query.searchParams.get('matches.tags.is_active')).toBe('eq.true');
        expect(query.searchParams.get('offset')).toBe('12');
        expect(query.searchParams.get('limit')).toBe('12');
        return Response.json(
          [0, 1].map((index) => ({
            id: `${USER.slice(0, -1)}${index}`,
            portfolio_id: USER,
            caption: `Photo ${index}`,
            storage_path: `photos/${index}.webp`,
            width: index === 0 ? 1600 : 400,
            height: index === 0 ? 2400 : 600,
            portfolios: { photographers: { display_name: 'Mai' }, studios: null },
            image_tags: [
              { tags: { id: USER, name: 'Soft', slug: 'soft', kind: 'mood', is_active: true } },
              {
                tags: {
                  id: USER,
                  name: 'Inactive',
                  slug: 'inactive',
                  kind: 'mood',
                  is_active: false,
                },
              },
            ],
          })),
        );
      }),
    );
    const photos = await createCloudCatalog({
      ...settings,
      API_PUBLIC_ORIGIN: 'https://api.example.test',
    })!.photos({
      photographerId: USER,
      page: 2,
      pageSize: 12,
      tag: 'soft',
    });
    expect(photos).toHaveLength(2);
    expect(photos[0].portfolioId).toBe(photos[1].portfolioId);
    expect(photos[0].id).not.toBe(photos[1].id);
    expect(new URL(photos[0].url).searchParams.get('path')).toBe('photos/0.webp');
    expect(photos[0].preview).toEqual({
      width: 800,
      url: photos[0].url + '&size=preview',
    });
    expect(photos[1].preview).toEqual({ width: 400, url: photos[1].url });
    expect(photos[0].tags).toHaveLength(1);
  });
  it('paginates filtered collections and excludes hidden-image and inactive tags', async () => {
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const query = new URL(url);
      expect(new Headers(init.headers).get('apikey')).toBe('public-test-key');
      expect(query.searchParams.get('status')).toBe('eq.published');
      expect(query.searchParams.get('deleted_at')).toBe('is.null');
      expect(query.searchParams.get('offset')).toBe('12');
      expect(query.searchParams.get('limit')).toBe('12');
      expect(query.searchParams.get('order')).toBe('title.asc,id.asc');
      expect(query.searchParams.get('or')).toBe(
        '(title.ilike."%portrait%",description.ilike."%portrait%")',
      );
      expect(query.searchParams.get('matches.image_tags.tags.slug')).toBe('eq.soft');
      expect(query.searchParams.get('matches.is_hidden')).toBe('eq.false');
      const tag = {
        id: USER,
        name: 'Soft',
        name_vi: 'Dịu',
        category: 'mood',
        slug: 'soft',
        kind: 'mood',
      };
      return Response.json([
        {
          id: USER,
          title: 'Portrait',
          description: 'Natural light',
          genre: 'portrait',
          status: 'published',
          owner_type: 'photographer',
          photographers: { display_name: 'Mai' },
          photographer_id: USER,
          studio_id: null,
          published_at: '2026-11-19T00:00:00Z',
          created_at: '2026-11-19T00:00:00Z',
          updated_at: '2026-11-19T00:00:00Z',
          portfolio_images: [
            {
              storage_path: 'hidden.webp',
              sort_order: 0,
              is_hidden: true,
              image_tags: [
                { tags: { ...tag, id: '22222222-2222-4222-8222-222222222222', name: 'Hidden' } },
              ],
            },
            {
              storage_path: 'visible.webp',
              sort_order: 1,
              is_hidden: false,
              image_tags: [{ tags: tag }, { tags: { ...tag, is_active: false } }],
            },
          ],
        },
      ]);
    });
    vi.stubGlobal('fetch', fetch);
    const data = await createCloudCatalog(settings)!.portfolios({
      page: 2,
      pageSize: 12,
      q: 'portrait',
      sort: 'name',
      tag: 'soft',
    });
    expect(data[0].ownerName).toBe('Mai');
    expect(data[0].coverUrl).toContain('/visible.webp');
    expect(data[0].tags).toMatchObject([{ id: USER, nameVi: 'Dịu', category: 'mood' }]);
    expect(data[0].tags).toHaveLength(1);
  });
  it('uses public credentials and exact name matching in Cloud', async () => {
    const displayName = 'Nguyễn _ 100% *';
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const request = new URL(url);
      expect(new Headers(init.headers).get('apikey')).toBe('public-test-key');
      if (request.pathname.endsWith('/providers')) {
        expect(request.searchParams.get('type')).toBe('eq.photographer');
        expect(request.searchParams.get('display_name')).toBe(`eq.${displayName}`);
        expect(request.searchParams.get('limit')).toBe('2');
        return Response.json([
          {
            id: USER,
            type: 'photographer',
            display_name: displayName,
            bio: '',
            city: '',
            district: '',
            genres: [],
            styles: [],
            price_from: null,
            rating_avg: null,
            review_count: 0,
          },
        ]);
      }
      if (request.pathname.endsWith('/photographers')) {
        expect(request.searchParams.get('id')).toBe(`eq.${USER}`);
        return Response.json([
          { cover_path: `${USER}/cover.webp`, profiles: { avatar_path: `${USER}/avatar.webp` } },
        ]);
      }
      expect(request.searchParams.get('photographer_id')).toBe(`eq.${USER}`);
      return Response.json([]);
    });
    vi.stubGlobal('fetch', fetch);
    await expect(
      createCloudCatalog(settings)!.detail('photographer', { displayName }),
    ).resolves.toMatchObject({
      provider: { id: USER, displayName },
      services: [],
      coverPath: `${USER}/cover.webp`,
      avatarPath: `${USER}/avatar.webp`,
    });
    expect(fetch).toHaveBeenCalledTimes(5);
  });

  it('resolves a username with public credentials and keeps UUIDs for related data', async () => {
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const request = new URL(url);
      expect(new Headers(init.headers).get('apikey')).toBe('public-test-key');
      if (request.pathname.endsWith('/photographers')) {
        if (request.searchParams.has('profiles.user_name')) {
          expect(request.searchParams.get('profiles.user_name')).toBe('eq.demo_client');
          return Response.json([{ id: USER, profiles: { user_name: 'demo_client' } }]);
        }
        return Response.json([
          { cover_path: null, profiles: { user_name: 'demo_client', avatar_path: null } },
        ]);
      }
      if (request.pathname.endsWith('/providers')) {
        expect(request.searchParams.get('id')).toBe(`eq.${USER}`);
        return Response.json([
          {
            id: USER,
            type: 'photographer',
            display_name: 'Demo',
            bio: '',
            city: '',
            district: '',
            genres: [],
            styles: [],
            price_from: null,
            rating_avg: null,
            review_count: 0,
          },
        ]);
      }
      expect(request.searchParams.get('photographer_id')).toBe(`eq.${USER}`);
      return Response.json([]);
    });
    vi.stubGlobal('fetch', fetch);
    await expect(
      createCloudCatalog(settings)!.detail('photographer', { userName: 'demo_client' }),
    ).resolves.toMatchObject({ provider: { id: USER }, userName: 'demo_client' });
  });

  it('never reads gallery images for an unpublished or deleted portfolio', async () => {
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const query = new URL(url);
      expect(query.pathname).toBe('/rest/v1/portfolios');
      expect(query.searchParams.get('status')).toBe('eq.published');
      expect(query.searchParams.get('deleted_at')).toBe('is.null');
      expect(new Headers(init.headers).get('apikey')).toBe('public-test-key');
      return Response.json([]);
    });
    vi.stubGlobal('fetch', fetch);
    await expect(createCloudCatalog(settings)!.portfolio(USER)).rejects.toMatchObject({
      status: 404,
      reason: 'portfolio_not_found',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('filters hidden gallery images and tolerates absent legacy source metadata', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const query = new URL(url);
        if (query.pathname.endsWith('/portfolios'))
          return Response.json([
            {
              id: USER,
              title: 'Public album',
              description: '',
              genre: 'portrait',
              status: 'published',
              owner_type: 'photographer',
              photographer_id: USER,
              studio_id: null,
              published_at: '2026-11-19T00:00:00Z',
              created_at: '2026-11-19T00:00:00Z',
              updated_at: '2026-11-19T00:00:00Z',
            },
          ]);
        if (query.pathname.endsWith('/providers')) return Response.json([{ id: USER }]);
        expect(query.pathname).toBe('/rest/v1/portfolio_images');
        expect(query.searchParams.get('is_hidden')).toBe('eq.false');
        expect(query.searchParams.get('portfolio_id')).toBe('eq.' + USER);
        return Response.json([
          {
            id: USER,
            portfolio_id: USER,
            storage_path: 'public/photo.webp',
            width: 800,
            height: 1000,
            caption: 'Portrait',
            sort_order: 0,
            provenance: 'captured',
            is_hidden: false,
            created_at: '2026-11-19T00:00:00Z',
            image_tags: [],
          },
        ]);
      }),
    );
    const album = await createCloudCatalog(settings)!.portfolio(USER);
    expect(album.images[0]).toMatchObject({
      source: null,
      licenseNote: null,
      url: 'https://cloud.example.test/storage/v1/object/public/portfolio-images/public/photo.webp',
    });
  });
  it('uses only the public credential for discovery and retains an empty cover', async () => {
    const calls: { url: URL; headers: Headers }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url: new URL(url), headers: new Headers(init.headers) });
        return Response.json(
          url.includes('/rpc/match_provider_packages')
            ? [
                {
                  id: USER,
                  type: 'photographer',
                  display_name: 'Demo',
                  bio: '',
                  city: '',
                  district: '',
                  genres: ['portrait'],
                  styles: [],
                  price_from: null,
                  rating_avg: null,
                  review_count: 0,
                },
              ]
            : [],
        );
      }),
    );
    const data = await createCloudCatalog(settings)!.list({
      page: 1,
      pageSize: 24,
      genre: 'portrait',
    });
    expect(data[0]).toMatchObject({ displayName: 'Demo', coverUrl: null });
    expect(calls.every((call) => call.headers.get('apikey') === 'public-test-key')).toBe(true);
    expect(calls[0].url.pathname).toContain('/rpc/match_provider_packages');
    expect(calls[1].url.searchParams.get('status')).toBe('eq.published');
    expect(calls[1].url.searchParams.get('deleted_at')).toBe('is.null');
  });
  it('includes photographer username and avatar in directory results', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/providers'))
          return Response.json([
            {
              id: USER,
              type: 'photographer',
              display_name: 'Demo',
              bio: '',
              city: '',
              district: '',
              genres: [],
              styles: [],
              price_from: null,
              rating_avg: null,
              review_count: 0,
            },
          ]);
        if (url.includes('/photographers'))
          return Response.json([
            { id: USER, profiles: { user_name: 'demo', avatar_path: `${USER}/avatar.webp` } },
          ]);
        return Response.json([]);
      }),
    );
    const data = await createCloudCatalog(settings)!.list(
      { page: 1, pageSize: 12 },
      'photographer',
    );
    expect(data[0]).toMatchObject({ userName: 'demo', avatarPath: `${USER}/avatar.webp` });
  });
  it('accepts nullable Vietnamese names and omits inactive database tags', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json([
          {
            id: USER,
            name: 'Portrait',
            slug: 'portrait',
            kind: 'setting',
            category: 'genre',
            name_vi: null,
            is_active: true,
          },
          { id: USER, name: 'Hidden', slug: 'hidden', kind: 'mood', is_active: false },
        ]),
      ),
    );
    await expect(createCloudCatalog(settings)!.tags()).resolves.toEqual([
      {
        id: USER,
        name: 'Portrait',
        slug: 'portrait',
        kind: 'setting',
        category: 'genre',
        nameVi: null,
      },
    ]);
  });
  it('reports an incomplete profile without creating it during a read', async () => {
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      expect(init.method).toBe('GET');
      return Response.json([]);
    });
    vi.stubGlobal('fetch', fetch);
    await expect(createCloudCatalog(settings)!.profile(USER)).rejects.toMatchObject({
      status: 404,
      reason: 'profile_required',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('returns the existing own profile on a repeated create and derives roles from rows', async () => {
    const calls: URL[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        expect(init.method).toBe('GET');
        const parsed = new URL(url);
        calls.push(parsed);
        return Response.json(parsed.pathname.endsWith('/profiles') ? [PROFILE] : []);
      }),
    );
    const result = await createCloudCatalog(settings)!.createProfile(USER, {
      userName: 'changed',
      displayName: 'Changed',
    });
    expect(result).toMatchObject({
      created: false,
      profile: { userName: 'demo_client', roles: ['client'] },
    });
    expect(
      calls.every(
        (url) =>
          url.searchParams.get(url.pathname.endsWith('/profiles') ? 'id' : 'user_id') ===
          'eq.' + USER,
      ),
    ).toBe(true);
  });
  it('recovers a same-user creation race without renaming the existing profile', async () => {
    let profileReads = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        if (init.method === 'POST') {
          expect(JSON.parse(String(init.body))).toMatchObject({
            id: USER,
            user_name: 'demo_client',
          });
          return Response.json({ code: '23505', message: 'duplicate' }, { status: 409 });
        }
        if (new URL(url).pathname.endsWith('/profiles'))
          return Response.json(++profileReads === 1 ? [] : [PROFILE]);
        return Response.json([]);
      }),
    );
    await expect(
      createCloudCatalog(settings)!.createProfile(USER, {
        userName: 'demo_client',
        displayName: 'Demo Client',
      }),
    ).resolves.toMatchObject({ created: false, profile: { id: USER } });
  });
});
