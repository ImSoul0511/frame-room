import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AUTH, bodyData, buildTestApp, closeTestApps } from '../../test/helpers/build-test-app.js';
import { buildApp } from '../app.js';
import { envSchema } from '../config/env.js';
import * as repo from '../repositories/catalog.js';
import * as profileRepo from '../repositories/profiles.js';
import type {
  OwnedPortfolio,
  OwnedService,
  Provider,
  PublicPortfolio,
  PublicReview,
  Service,
  ServiceAddOn,
  Studio,
  StudioInvitation,
  StudioResource,
  Tag,
} from '../schemas/catalog.js';

vi.mock('../repositories/catalog.js');
vi.mock('../repositories/profiles.js');
const verifyUpload = vi.hoisted(() => vi.fn());
vi.mock('../lib/portfolio-upload.js', () => ({
  createPortfolioUploadVerifier: () => verifyUpload,
}));

const PHOTOGRAPHER_ID = '22222222-2222-4222-8222-222222222222';
const STUDIO_ID = '33333333-3333-4333-8333-333333333333';
const SERVICE_ID = '44444444-4444-4444-8444-444444444444';
const PORTFOLIO_ID = '55555555-5555-4555-8555-555555555555';
const REVIEW_ID = '66666666-6666-4666-8666-666666666666';
const BOOKING_ID = '77777777-7777-4777-8777-777777777777';
const AUTHOR_ID = '88888888-8888-4888-8888-888888888888';
const TAG_ID = '99999999-9999-4999-8999-999999999999';
const USER_ID = '11111111-1111-4111-8111-111111111111';

const PHOTOGRAPHER_PROVIDER: Provider = {
  id: PHOTOGRAPHER_ID,
  type: 'photographer',
  displayName: 'Minh Lens',
  bio: 'Portrait photographer',
  city: 'Ho Chi Minh',
  district: 'District 1',
  genres: ['portrait', 'fashion'],
  styles: ['cinematic'],
  priceFrom: 1500000,
  ratingAvg: 4.8,
  reviewCount: 12,
};

const STUDIO_PROVIDER: Provider = {
  ...PHOTOGRAPHER_PROVIDER,
  id: STUDIO_ID,
  type: 'studio',
  displayName: 'Daylight Studio',
};

const SERVICE: Service = {
  id: SERVICE_ID,
  name: 'Standard Portrait',
  description: '2 hours shoot',
  genre: 'portrait',
  durationMinutes: 120,
  price: 1500000,
  photoCount: 20,
  retouchedCount: 10,
  isActive: true,
  ownerType: 'photographer',
  photographerId: PHOTOGRAPHER_ID,
  studioId: null,
};

const PORTFOLIO: PublicPortfolio = {
  id: PORTFOLIO_ID,
  title: 'Editorial 2026',
  description: 'Selected works',
  genre: 'portrait',
  status: 'published',
  ownerType: 'photographer',
  photographerId: PHOTOGRAPHER_ID,
  studioId: null,
  publishedAt: '2026-11-13T00:00:00.000Z',
  createdAt: '2026-11-13T00:00:00.000Z',
  updatedAt: '2026-11-13T00:00:00.000Z',
  coverUrl: null,
};

const REVIEW: PublicReview = {
  id: REVIEW_ID,
  bookingId: BOOKING_ID,
  authorId: AUTHOR_ID,
  authorName: 'Lan Anh',
  photographerId: PHOTOGRAPHER_ID,
  studioId: null,
  rating: 5,
  comment: 'Great session',
  createdAt: '2026-11-13T00:00:00.000Z',
  updatedAt: '2026-11-13T00:00:00.000Z',
};

const TAG: Tag = {
  id: TAG_ID,
  name: 'Warm',
  slug: 'warm',
  kind: 'tone',
};

const NONE = undefined as never;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repo.isStudioProfessional).mockResolvedValue(true);
  verifyUpload.mockResolvedValue({ width: 1200, height: 800 });
  vi.mocked(repo.listTagsForPortfolios).mockResolvedValue([]);
});
afterEach(closeTestApps);

describe('Search for eligible studio invitees', () => {
  const path = `/v1/studios/${STUDIO_ID}/invitable-photographers`;

  it('looks up a verified email and applies normal eligibility to the matched user', async () => {
    const candidate = { id: PHOTOGRAPHER_ID, displayName: 'Minh Lens', userName: 'minh_lens' };
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(profileRepo.findProfileByVerifiedEmail).mockResolvedValue({
      ...candidate,
      userId: USER_ID,
    });
    vi.mocked(repo.listInvitablePhotographers).mockResolvedValue([candidate]);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: path,
      headers: AUTH,
      payload: { email: ' Minh@Example.Test ' },
    });

    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([candidate]);
    expect(profileRepo.findProfileByVerifiedEmail).toHaveBeenCalledWith(
      expect.anything(),
      'minh@example.test',
    );
    expect(repo.listInvitablePhotographers).toHaveBeenCalledWith(expect.anything(), STUDIO_ID, {
      userId: USER_ID,
    });
  });

  it('checks manager access before a lookup and rejects incomplete emails', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(false);
    const app = await buildTestApp();
    const denied = await app.inject({
      method: 'POST',
      url: path,
      headers: AUTH,
      payload: { email: 'minh@example.test' },
    });
    expect(denied.statusCode).toBe(403);
    const invalid = await app.inject({
      method: 'POST',
      url: path,
      headers: AUTH,
      payload: { email: 'minh@' },
    });
    expect(invalid.statusCode).toBe(400);
    expect(profileRepo.findProfileByVerifiedEmail).not.toHaveBeenCalled();
  });

  it('searches verified accounts using the requested studio role', async () => {
    const account = { id: USER_ID, displayName: 'Linh', userName: 'linh' };
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(profileRepo.findProfileByVerifiedEmail).mockResolvedValue({
      ...account,
      userId: USER_ID,
    });
    vi.mocked(repo.listInvitableAccounts).mockResolvedValue([account]);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: `/v1/studios/${STUDIO_ID}/invitable-members`,
      headers: AUTH,
      payload: { email: ' Linh@Example.Test ', role: 'manager' },
    });
    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([account]);
    expect(profileRepo.findProfileByVerifiedEmail).toHaveBeenCalledWith(
      expect.anything(),
      'linh@example.test',
    );
    expect(repo.listInvitableAccounts).toHaveBeenCalledWith(
      expect.anything(),
      STUDIO_ID,
      'manager',
      { userId: USER_ID },
    );
  });
});

describe('GET /v1/explore', () => {
  it('accepts the additional genres present in the database', async () => {
    vi.mocked(repo.discoverProviders).mockResolvedValue([
      { ...PHOTOGRAPHER_PROVIDER, genres: ['drink'], coverUrl: null },
    ]);

    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/v1/explore?genre=drink' });

    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([expect.objectContaining({ genres: ['drink'] })]);
  });

  it('returns public providers with coverUrl and applies default pagination without auth', async () => {
    vi.mocked(repo.discoverProviders).mockResolvedValue([
      { ...PHOTOGRAPHER_PROVIDER, coverUrl: 'user-1/port-1/cover.webp' },
    ]);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/explore?genre=portrait&city=Ho%20Chi%20Minh&priceMax=2000000&page=1&pageSize=10',
    });

    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([
      expect.objectContaining({
        id: PHOTOGRAPHER_ID,
        displayName: 'Minh Lens',
        coverUrl: expect.stringContaining('user-1/port-1/cover.webp'),
      }),
    ]);
    expect(repo.discoverProviders).toHaveBeenCalledWith(expect.anything(), {
      genre: 'portrait',
      city: 'Ho Chi Minh',
      priceMax: 2000000,
      page: 1,
      pageSize: 10,
    });
  });

  it('returns 400 when pageSize exceeds 50 or city is empty', async () => {
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/explore?pageSize=51',
    });
    expect(res.statusCode).toBe(400);

    const emptyCityRes = await app.inject({
      method: 'GET',
      url: '/v1/explore?city=',
    });
    expect(emptyCityRes.statusCode).toBe(400);
    expect(repo.discoverProviders).not.toHaveBeenCalled();
  });
});

describe('GET /v1/photographers and GET /v1/photographers/:id', () => {
  it('passes search text and province filters to provider discovery', async () => {
    vi.mocked(repo.listProvidersByType).mockResolvedValue([PHOTOGRAPHER_PROVIDER]);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: `/v1/photographers?${new URLSearchParams({ q: 'Minh', city: 'Hồ Chí Minh' })}`,
    });
    expect(res.statusCode).toBe(200);
    expect(repo.listProvidersByType).toHaveBeenCalledWith(expect.anything(), 'photographer', {
      q: 'Minh',
      city: 'Hồ Chí Minh',
      page: 1,
      pageSize: 20,
    });
  });
  it('lists public photographers with default pagination (200)', async () => {
    vi.mocked(repo.listProvidersByType).mockResolvedValue([PHOTOGRAPHER_PROVIDER]);
    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/v1/photographers' });
    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([PHOTOGRAPHER_PROVIDER]);
    expect(repo.listProvidersByType).toHaveBeenCalledWith(expect.anything(), 'photographer', {
      page: 1,
      pageSize: 20,
    });
  });

  it('returns photographer detail with active services, published portfolios and visible reviews', async () => {
    vi.mocked(repo.findProviderById).mockResolvedValue(PHOTOGRAPHER_PROVIDER);
    vi.mocked(repo.findPhotographerProfileImages).mockResolvedValue({
      coverPath: 'user-1/cover.webp',
      avatarPath: 'user-1/avatar.webp',
    });
    vi.mocked(repo.listActiveServicesByProvider).mockResolvedValue([SERVICE]);
    vi.mocked(repo.listPublishedPortfoliosByProvider).mockResolvedValue([PORTFOLIO]);
    vi.mocked(repo.listVisibleReviewsByProvider).mockResolvedValue([REVIEW]);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: `/v1/photographers/${PHOTOGRAPHER_ID}`,
    });

    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toMatchObject({
      provider: { id: PHOTOGRAPHER_ID, type: 'photographer' },
      coverPath: 'user-1/cover.webp',
      avatarPath: 'user-1/avatar.webp',
      services: [{ id: SERVICE_ID }],
      portfolios: [{ id: PORTFOLIO_ID, coverUrl: null }],
      reviews: [{ id: REVIEW_ID, authorName: 'Lan Anh' }],
    });
  });

  it('returns 404 photographer_not_found when missing or hidden', async () => {
    vi.mocked(repo.findProviderById).mockResolvedValue(NONE);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: `/v1/photographers/${PHOTOGRAPHER_ID}`,
    });
    expect(res.statusCode).toBe(404);
    expect(res.body).toContain('photographer_not_found');
  });

  it('resolves a normalized username to the photographer UUID', async () => {
    vi.mocked(repo.findPhotographerByUserName).mockResolvedValue(PHOTOGRAPHER_PROVIDER);
    vi.mocked(repo.findPhotographerProfileImages).mockResolvedValue({
      userName: 'admin',
      coverPath: null,
      avatarPath: null,
    });
    vi.mocked(repo.listActiveServicesByProvider).mockResolvedValue([]);
    vi.mocked(repo.listPublishedPortfoliosByProvider).mockResolvedValue([]);
    vi.mocked(repo.listVisibleReviewsByProvider).mockResolvedValue([]);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/photographers/by-username?userName=ADMIN',
    });
    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toMatchObject({ provider: { id: PHOTOGRAPHER_ID }, userName: 'admin' });
    expect(repo.findPhotographerByUserName).toHaveBeenCalledWith(expect.anything(), 'admin');
    expect(repo.listActiveServicesByProvider).toHaveBeenCalledWith(
      expect.anything(),
      'photographer',
      PHOTOGRAPHER_ID,
    );
  });

  it('returns 404 for an unknown username', async () => {
    vi.mocked(repo.findPhotographerByUserName).mockResolvedValue(undefined);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/photographers/by-username?userName=unknown',
    });
    expect(res.statusCode).toBe(404);
  });

  it('returns 404 when there is no exact display name match', async () => {
    vi.mocked(repo.findPhotographersByDisplayName).mockResolvedValue([]);
    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/v1/photographers/Unknown%20Name' });
    expect(res.statusCode).toBe(404);
    expect(res.body).toContain('photographer_not_found');
  });

  it('resolves an encoded Vietnamese display name and loads detail for the matched UUID', async () => {
    const displayName = 'Nguyễn Minh Anh';
    vi.mocked(repo.findPhotographersByDisplayName).mockResolvedValue([
      { ...PHOTOGRAPHER_PROVIDER, displayName },
    ]);
    vi.mocked(repo.listActiveServicesByProvider).mockResolvedValue([SERVICE]);
    vi.mocked(repo.listPublishedPortfoliosByProvider).mockResolvedValue([]);
    vi.mocked(repo.listVisibleReviewsByProvider).mockResolvedValue([]);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: `/v1/photographers/${encodeURIComponent(displayName)}`,
    });
    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toMatchObject({
      provider: { id: PHOTOGRAPHER_ID, displayName },
      services: [{ id: SERVICE_ID }],
    });
    expect(repo.findPhotographersByDisplayName).toHaveBeenCalledWith(
      expect.anything(),
      displayName,
    );
    expect(repo.listActiveServicesByProvider).toHaveBeenCalledWith(
      expect.anything(),
      'photographer',
      PHOTOGRAPHER_ID,
    );
  });

  it('returns 409 for a duplicate public name without loading an arbitrary profile', async () => {
    vi.mocked(repo.findPhotographersByDisplayName).mockResolvedValue([
      { ...PHOTOGRAPHER_PROVIDER, displayName: 'me' },
      { ...PHOTOGRAPHER_PROVIDER, id: STUDIO_ID, displayName: 'me' },
    ]);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/photographers/by-name?displayName=me',
    });
    expect(res.statusCode).toBe(409);
    expect(res.body).toContain('photographer_display_name_ambiguous');
    expect(repo.listActiveServicesByProvider).not.toHaveBeenCalled();
  });

  it('rejects a blank display name', async () => {
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/photographers/by-name?displayName=%20',
    });
    expect(res.statusCode).toBe(400);
  });

  it('keeps static /v1/photographers/me matched before /v1/photographers/:id', async () => {
    vi.mocked(profileRepo.findPhotographer).mockResolvedValue(NONE);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/photographers/me',
      headers: AUTH,
    });
    expect(res.statusCode).toBe(200);
    expect(repo.findProviderById).not.toHaveBeenCalled();
  });
});

describe('GET /v1/studios and GET /v1/studios/:id', () => {
  it('resolves a studio username without looking up a photographer', async () => {
    vi.mocked(repo.findStudioByUserName).mockResolvedValue(STUDIO_PROVIDER);
    vi.mocked(repo.findStudioProfileImages).mockResolvedValue({
      userName: 'day_light',
      avatarPath: null,
      coverPath: null,
    });
    vi.mocked(repo.listActiveServicesByProvider).mockResolvedValue([]);
    vi.mocked(repo.listPublishedPortfoliosByProvider).mockResolvedValue([]);
    vi.mocked(repo.listVisibleReviewsByProvider).mockResolvedValue([]);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/studios/by-username?userName=DAY_LIGHT',
    });
    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toMatchObject({ provider: { id: STUDIO_ID }, userName: 'day_light' });
    expect(repo.findStudioByUserName).toHaveBeenCalledWith(expect.anything(), 'day_light');
    expect(repo.findPhotographerByUserName).not.toHaveBeenCalled();
  });
  it('lists public studios with filters and pagination (200)', async () => {
    vi.mocked(repo.listProvidersByType).mockResolvedValue([STUDIO_PROVIDER]);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/studios?genre=portrait&page=2&pageSize=5',
    });
    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([STUDIO_PROVIDER]);
    expect(repo.listProvidersByType).toHaveBeenCalledWith(expect.anything(), 'studio', {
      genre: 'portrait',
      page: 2,
      pageSize: 5,
    });
  });

  it('returns 404 studio_not_found when studio is missing or hidden', async () => {
    vi.mocked(repo.findProviderById).mockResolvedValue(NONE);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: `/v1/studios/${STUDIO_ID}`,
    });
    expect(res.statusCode).toBe(404);
    expect(res.body).toContain('studio_not_found');
  });
});

describe('GET /v1/tags', () => {
  it('returns all tags ordered by kind and name', async () => {
    vi.mocked(repo.listTags).mockResolvedValue([TAG]);
    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/v1/tags' });
    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([TAG]);
  });
});

// ---------- 102b: Studios & Team ----------

const STUDIO_INPUT = {
  name: 'Daylight Studio',
  description: 'Natural light studio in D1',
  city: 'Ho Chi Minh',
  district: 'District 1',
  address: '123 Le Loi',
  contactEmail: 'studio@example.test',
  genres: ['portrait', 'fashion'] as const,
};

const STUDIO: Studio = {
  ...STUDIO_INPUT,
  genres: ['portrait', 'fashion'],
  id: STUDIO_ID,
  createdBy: USER_ID,
  isHidden: false,
  createdAt: '2026-11-13T00:00:00.000Z',
  updatedAt: '2026-11-13T00:00:00.000Z',
};

describe('GET /v1/me/studios', () => {
  it('returns studios where the caller is a member (200)', async () => {
    vi.mocked(repo.listStudiosForUser).mockResolvedValue([{ ...STUDIO, role: 'manager' }]);
    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/v1/me/studios', headers: AUTH });
    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([expect.objectContaining({ id: STUDIO_ID, role: 'manager' })]);
    expect(repo.listStudiosForUser).toHaveBeenCalledWith(expect.anything(), 'user-1');
  });

  it('returns 401 without authorization header', async () => {
    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/v1/me/studios' });
    expect(res.statusCode).toBe(401);
  });
});

describe('POST /v1/studios', () => {
  it.each([undefined, null, 'invalid'])(
    'validates optional contact email %s',
    async (contactEmail) => {
      vi.mocked(repo.insertStudio).mockResolvedValue({ ...STUDIO, contactEmail: null });
      const app = await buildTestApp();
      const res = await app.inject({
        method: 'POST',
        url: '/v1/studios',
        payload: { ...STUDIO_INPUT, contactEmail },
        headers: AUTH,
      });
      expect(res.statusCode).toBe(contactEmail === 'invalid' ? 400 : 201);
    },
  );

  it('creates a studio and adds the caller as initial manager (201)', async () => {
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.insertStudio).mockResolvedValue(STUDIO);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: '/v1/studios',
      payload: STUDIO_INPUT,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(201);
    expect(bodyData(res)).toMatchObject({ id: STUDIO_ID, name: 'Daylight Studio' });
    expect(repo.insertStudioMember).toHaveBeenCalledWith(
      expect.anything(),
      STUDIO_ID,
      'user-1',
      'manager',
    );
  });

  it('rejects studio creation by booking-only customers', async () => {
    vi.mocked(repo.isStudioProfessional).mockResolvedValue(false);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: '/v1/studios',
      payload: STUDIO_INPUT,
      headers: AUTH,
    });
    expect(res.statusCode).toBe(403);
    expect(repo.insertStudio).not.toHaveBeenCalled();
    expect(repo.insertStudioMember).not.toHaveBeenCalled();
  });
});

describe('studio username availability', () => {
  it.each([true, false])(
    'checks current membership before lookup (manager %s)',
    async (manager) => {
      vi.mocked(repo.isStudioManager).mockResolvedValue(manager);
      vi.mocked(repo.studioHandleAvailability).mockResolvedValue({ available: false });
      const app = await buildTestApp();
      const response = await app.inject({
        method: 'GET',
        headers: AUTH,
        url: `/v1/studios/${STUDIO_ID}/username-availability?userName=SUN_DAY`,
      });
      expect(response.statusCode).toBe(manager ? 200 : 403);
      if (manager) {
        expect(repo.studioHandleAvailability).toHaveBeenCalledWith(
          expect.anything(),
          STUDIO_ID,
          'sun_day',
        );
        expect(bodyData(response)).toEqual({ available: false });
      } else expect(repo.studioHandleAvailability).not.toHaveBeenCalled();
    },
  );
});

describe('PATCH /v1/studios/:id', () => {
  it.each([
    [true, ' Day_Light ', 200],
    [false, 'day_light', 403],
    [true, 'bad name', 400],
  ] as const)('checks studio username changes (%s, %s)', async (manager, userName, status) => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(manager);
    vi.mocked(repo.updateStudio).mockResolvedValue({ ...STUDIO, userName: 'day_light' });
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/studios/${STUDIO_ID}`,
      headers: AUTH,
      payload: { userName },
    });
    expect(res.statusCode).toBe(status);
    if (status === 200)
      expect(repo.updateStudio).toHaveBeenCalledWith(expect.anything(), STUDIO_ID, {
        userName: 'day_light',
      });
    else expect(repo.updateStudio).not.toHaveBeenCalled();
  });
  it('rejects photo changes from a studio member without manager permission', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(false);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/studios/${STUDIO_ID}/profile-images`,
      payload: { kind: 'cover', storagePath: `studios/${STUDIO_ID}/cover.webp` },
      headers: AUTH,
    });
    expect(res.statusCode).toBe(403);
    expect(res.body).toContain('studio_manager_required');
  });

  it('updates studio details when caller is a current manager (200)', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.updateStudio).mockResolvedValue({ ...STUDIO, name: 'Updated Studio' });

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/studios/${STUDIO_ID}`,
      payload: { ...STUDIO_INPUT, name: 'Updated Studio' },
      headers: AUTH,
    });

    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toMatchObject({ name: 'Updated Studio' });
  });

  it('returns 403 studio_manager_required when caller is not a manager', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(false);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/studios/${STUDIO_ID}`,
      payload: STUDIO_INPUT,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(403);
    expect(res.body).toContain('studio_manager_required');
    expect(repo.updateStudio).not.toHaveBeenCalled();
  });
});

describe('GET /v1/studios/:id/team', () => {
  it('returns team members for a studio manager (200)', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.listStudioTeam).mockResolvedValue([
      {
        studioId: STUDIO_ID,
        userId: USER_ID,
        role: 'manager',
        joinedAt: '2026-11-13T00:00:00.000Z',
        displayName: 'Khai',
        userName: 'khai',
        photographerId: PHOTOGRAPHER_ID,
      },
    ]);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: `/v1/studios/${STUDIO_ID}/team`,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([
      expect.objectContaining({
        userId: USER_ID,
        role: 'manager',
        photographerId: PHOTOGRAPHER_ID,
      }),
    ]);
  });

  it('returns 403 studio_manager_required when caller is not a manager', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(false);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: `/v1/studios/${STUDIO_ID}/team`,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(403);
    expect(res.body).toContain('studio_manager_required');
  });
});

// ---------- 102c: Services ----------

const SERVICE_INPUT = {
  name: 'Standard Portrait',
  description: '2 hours shoot',
  genre: 'portrait' as const,
  durationMinutes: 120,
  price: 1500000,
  photoCount: 20,
  retouchedCount: 10,
  isActive: true,
};

const OWNED_SERVICE: OwnedService = {
  ...SERVICE_INPUT,
  id: SERVICE_ID,
  ownerType: 'photographer',
  photographerId: PHOTOGRAPHER_ID,
  studioId: null,
  createdAt: '2026-11-13T00:00:00.000Z',
  updatedAt: '2026-11-13T00:00:00.000Z',
};

describe('GET /v1/services/:id', () => {
  it('returns service terms, linked album previews and add-ons without requiring auth', async () => {
    vi.mocked(repo.findActivePublicService).mockResolvedValue({
      service: SERVICE,
      provider: {
        id: PHOTOGRAPHER_ID,
        type: 'photographer',
        displayName: 'Minh Lens',
        userName: 'minh_lens',
      },
    });
    vi.mocked(repo.listPublicServicePortfolios).mockResolvedValue([
      {
        id: PORTFOLIO_ID,
        title: PORTFOLIO.title,
        description: PORTFOLIO.description,
        previews: [
          {
            id: TAG_ID,
            caption: 'Studio portrait',
            url: 'user/album/portrait.webp',
            width: 800,
            height: 1200,
          },
        ],
      },
    ]);
    vi.mocked(repo.listActiveServiceAddOns).mockResolvedValue([ADDON]);

    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: `/v1/services/${SERVICE_ID}` });

    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toMatchObject({
      service: { id: SERVICE_ID, price: SERVICE.price },
      provider: { userName: 'minh_lens' },
      portfolios: [
        {
          id: PORTFOLIO_ID,
          previews: [{ url: expect.stringContaining('portrait.webp'), width: 800, height: 1200 }],
        },
      ],
      addOns: [{ id: ADDON.id, name: ADDON.name, price: ADDON.price }],
    });
  });

  it('returns 404 for unavailable services before reading their linked content', async () => {
    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: `/v1/services/${SERVICE_ID}` });

    expect(res.statusCode).toBe(404);
    expect(res.body).toContain('service_not_found');
    expect(repo.listPublicServicePortfolios).not.toHaveBeenCalled();
    expect(repo.listActiveServiceAddOns).not.toHaveBeenCalled();
  });
});

describe('GET /v1/me/services', () => {
  it('lists services owned by the caller or managed studios (200)', async () => {
    vi.mocked(repo.listOwnedServices).mockResolvedValue([OWNED_SERVICE]);
    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/v1/me/services', headers: AUTH });
    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([expect.objectContaining({ id: SERVICE_ID })]);
    expect(repo.listOwnedServices).toHaveBeenCalledWith(expect.anything(), 'user-1');
  });
});

describe('POST /v1/services and POST /v1/studios/:id/services', () => {
  it('creates a personal service when caller has a photographer profile (201)', async () => {
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.insertPersonalService).mockResolvedValue(OWNED_SERVICE);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: '/v1/services',
      payload: SERVICE_INPUT,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(201);
    expect(bodyData(res)).toMatchObject({ id: SERVICE_ID, ownerType: 'photographer' });
    expect(repo.insertPersonalService).toHaveBeenCalledWith(
      expect.anything(),
      PHOTOGRAPHER_ID,
      expect.objectContaining({ name: 'Standard Portrait' }),
    );
  });

  it('returns 403 photographer_profile_required when creating personal service without photographer profile', async () => {
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(NONE);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: '/v1/services',
      payload: SERVICE_INPUT,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(403);
    expect(res.body).toContain('photographer_profile_required');
  });

  it('creates a studio service when caller is a current manager (201)', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.insertStudioService).mockResolvedValue({
      ...OWNED_SERVICE,
      ownerType: 'studio',
      photographerId: null,
      studioId: STUDIO_ID,
    });
    vi.mocked(repo.replaceServicePortfolios).mockResolvedValue(true);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: `/v1/studios/${STUDIO_ID}/services`,
      payload: { ...SERVICE_INPUT, portfolioIds: [PORTFOLIO_ID, PORTFOLIO_ID] },
      headers: AUTH,
    });

    expect(res.statusCode).toBe(201);
    expect(bodyData(res)).toMatchObject({
      ownerType: 'studio',
      studioId: STUDIO_ID,
      portfolioIds: [PORTFOLIO_ID],
    });
    expect(repo.replaceServicePortfolios).toHaveBeenCalledWith(expect.anything(), SERVICE_ID, [
      PORTFOLIO_ID,
    ]);
  });

  it('returns 403 studio_manager_required when non-manager creates a studio service', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(false);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: `/v1/studios/${STUDIO_ID}/services`,
      payload: SERVICE_INPUT,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(403);
    expect(res.body).toContain('studio_manager_required');
  });
});

describe('PATCH /v1/services/:id and DELETE /v1/services/:id', () => {
  it('updates an owned personal service (200)', async () => {
    vi.mocked(repo.findServiceOwnership).mockResolvedValue({
      id: SERVICE_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.updateService).mockResolvedValue({ ...OWNED_SERVICE, price: 2000000 });

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/services/${SERVICE_ID}`,
      payload: { ...SERVICE_INPUT, price: 2000000 },
      headers: AUTH,
    });

    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toMatchObject({ price: 2000000 });
    expect(repo.replaceServicePortfolios).not.toHaveBeenCalled();
  });

  it('clears links when given an empty array and rejects unavailable albums', async () => {
    vi.mocked(repo.findServiceOwnership).mockResolvedValue({
      id: SERVICE_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.updateService).mockResolvedValue(OWNED_SERVICE);
    vi.mocked(repo.replaceServicePortfolios)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const app = await buildTestApp();
    const update = (portfolioIds: string[]) =>
      app.inject({
        method: 'PATCH',
        url: `/v1/services/${SERVICE_ID}`,
        headers: AUTH,
        payload: { ...SERVICE_INPUT, portfolioIds },
      });

    const cleared = await update([]);
    expect(cleared.statusCode).toBe(200);
    expect(bodyData(cleared)).toMatchObject({ portfolioIds: [] });
    const invalid = await update([PORTFOLIO_ID]);
    expect(invalid.statusCode).toBe(404);
    expect(invalid.body).toContain('portfolio_not_found');
  });

  it('returns 403 not_resource_owner when updating another photographer service', async () => {
    vi.mocked(repo.findServiceOwnership).mockResolvedValue({
      id: SERVICE_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(NONE);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/services/${SERVICE_ID}`,
      payload: SERVICE_INPUT,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(403);
    expect(res.body).toContain('not_resource_owner');
  });

  it('returns 404 service_not_found when deleting a missing service', async () => {
    vi.mocked(repo.findServiceOwnership).mockResolvedValue(NONE);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'DELETE',
      url: `/v1/services/${SERVICE_ID}`,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(404);
    expect(res.body).toContain('service_not_found');
  });

  it.each([
    ['personal', true, 204],
    ['personal', false, 403],
    ['studio', false, 403],
  ] as const)('checks %s package retirement for owner %s', async (scope, owner, status) => {
    vi.mocked(repo.findServiceOwnership).mockResolvedValue({
      id: SERVICE_ID,
      photographerId: scope === 'personal' ? PHOTOGRAPHER_ID : null,
      studioId: scope === 'studio' ? STUDIO_ID : null,
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(owner ? PHOTOGRAPHER_ID : AUTHOR_ID);
    vi.mocked(repo.isStudioManager).mockResolvedValue(owner);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'DELETE',
      url: '/v1/services/' + SERVICE_ID,
      headers: AUTH,
    });
    expect(res.statusCode).toBe(status);
    expect(repo.softDeleteService).toHaveBeenCalledTimes(owner ? 1 : 0);
    if (scope === 'studio')
      expect(repo.isStudioManager).toHaveBeenCalledWith(expect.anything(), STUDIO_ID, 'user-1');
  });

  it('soft-deletes an owned studio service and returns 204', async () => {
    vi.mocked(repo.findServiceOwnership).mockResolvedValue({
      id: SERVICE_ID,
      photographerId: null,
      studioId: STUDIO_ID,
    });
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'DELETE',
      url: `/v1/services/${SERVICE_ID}`,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(repo.softDeleteService).toHaveBeenCalledWith(expect.anything(), SERVICE_ID);
  });
});

// ---------- 102d: Portfolios & Images ----------

const IMAGE_ID = '55555555-5555-4555-8555-555555555555';

const PORTFOLIO_INPUT = {
  title: 'Golden Hour Portraits',
  description: 'Shot in Saigon at sunset',
  genre: 'portrait' as const,
  status: 'published' as const,
};

const OWNED_PORTFOLIO: OwnedPortfolio = {
  ...PORTFOLIO_INPUT,
  id: PORTFOLIO_ID,
  ownerType: 'photographer',
  photographerId: PHOTOGRAPHER_ID,
  studioId: null,
  publishedAt: '2026-11-13T00:00:00.000Z',
  createdAt: '2026-11-13T00:00:00.000Z',
  updatedAt: '2026-11-13T00:00:00.000Z',
};

const IMAGE_ROW: repo.PortfolioImageRow = {
  id: IMAGE_ID,
  portfolioId: PORTFOLIO_ID,
  storagePath: 'p/img1.jpg',
  width: 1200,
  height: 800,
  caption: 'Frame 1',
  sortOrder: 0,
  provenance: 'captured',
  source: null,
  licenseNote: null,
  isHidden: false,
  createdAt: '2026-11-13T00:00:00.000Z',
};

describe('GET /v1/me/portfolios and GET /v1/portfolios', () => {
  it('lists portfolios owned by the caller including hidden moderation status (200)', async () => {
    vi.mocked(repo.listOwnedPortfolios).mockResolvedValue([
      OWNED_PORTFOLIO,
      { ...OWNED_PORTFOLIO, status: 'hidden' },
    ]);
    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/v1/me/portfolios', headers: AUTH });
    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([
      expect.objectContaining({ id: PORTFOLIO_ID, status: 'published' }),
      expect.objectContaining({ id: PORTFOLIO_ID, status: 'hidden' }),
    ]);
  });

  it('lists public published portfolios with coverUrl (200)', async () => {
    vi.mocked(repo.listPublicPortfolios).mockResolvedValue([
      { ...OWNED_PORTFOLIO, coverUrl: 'covers/golden.jpg' },
    ]);
    vi.mocked(repo.listTagsForPortfolios).mockResolvedValue([
      { ...TAG, portfolioId: PORTFOLIO_ID },
    ]);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/portfolios?genre=portrait&tag=warm-tone&q=golden&sort=name&page=2&pageSize=12',
    });

    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([
      expect.objectContaining({
        id: PORTFOLIO_ID,
        coverUrl: 'covers/golden.jpg',
        tags: [TAG],
      }),
    ]);
    expect(repo.listPublicPortfolios).toHaveBeenCalledWith(expect.anything(), {
      genre: 'portrait',
      tag: 'warm-tone',
      q: 'golden',
      sort: 'name',
      page: 2,
      pageSize: 12,
    });
    expect(bodyData(res)[0].tags[0]).not.toHaveProperty('portfolioId');
  });
  it('rejects unsupported collection ordering before reading data', async () => {
    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/v1/portfolios?sort=unexpected' });
    expect(res.statusCode).toBe(400);
    expect(repo.listPublicPortfolios).not.toHaveBeenCalled();
  });
});

describe('GET /v1/photos', () => {
  it('checks one row past a ranked page but advances by the requested size', async () => {
    const ranked = [REVIEW_ID, AUTHOR_ID].map((id) => ({
      id,
      portfolioId: PORTFOLIO_ID,
      width: 800,
      height: 600,
      caption: 'Chân dung',
      storagePath: id + '.webp',
      ownerName: 'Mai',
      tags: [TAG],
    }));
    vi.mocked(repo.searchDiscoveryPhotos)
      .mockResolvedValueOnce(ranked)
      .mockResolvedValueOnce(ranked.slice(1));
    const app = await buildTestApp();
    const path = '/v1/photos?pagination=explicit&pageSize=1&q=chan+dung&page=';
    for (const page of [1, 2]) {
      const response = await app.inject(path + page);
      expect(response.statusCode).toBe(200);
      expect(bodyData(response)).toEqual({
        items: [expect.objectContaining({ id: ranked[page - 1]!.id })],
        hasMore: page === 1,
      });
      expect(vi.mocked(repo.searchDiscoveryPhotos).mock.calls.at(-1)?.[1].slice(-2)).toEqual([
        2,
        page - 1,
      ]);
    }
  });

  it('ends on a full page of unranked photos when the probe finds no more rows', async () => {
    vi.mocked(repo.listDiscoveryPhotos).mockResolvedValueOnce([
      {
        id: REVIEW_ID,
        portfolioId: PORTFOLIO_ID,
        url: 'photo.webp',
        caption: '',
        ownerName: 'Mai',
        tags: [TAG],
      },
    ]);
    const app = await buildTestApp();
    const response = await app.inject('/v1/photos?pagination=explicit&pageSize=1&page=2');
    expect(response.statusCode).toBe(200);
    expect(bodyData(response)).toEqual({
      items: [expect.objectContaining({ id: REVIEW_ID })],
      hasMore: false,
    });
  });
  it('searches keywords and assigned tags with relevance when the encoder is absent', async () => {
    vi.mocked(repo.searchDiscoveryPhotos).mockResolvedValue([
      {
        id: REVIEW_ID,
        portfolioId: PORTFOLIO_ID,
        width: 800,
        height: 600,
        caption: '',
        storagePath: 'album/photo.webp',
        ownerName: 'Mai',
        tags: [TAG],
      },
    ]);
    const app = await buildTestApp();
    const q = 'chân dung ngược sáng';
    const res = await app.inject(`/v1/photos?q=${encodeURIComponent(q)}&genre=portrait&tag=warm`);
    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([expect.objectContaining({ id: REVIEW_ID, tags: [TAG] })]);
    expect(repo.searchDiscoveryPhotos).toHaveBeenCalledWith(expect.anything(), [
      q,
      null,
      expect.stringContaining('siglip2'),
      'portrait',
      null,
      ['warm'],
      null,
      null,
      'relevance',
      expect.any(Number),
      0,
    ]);
    expect(repo.listDiscoveryPhotos).not.toHaveBeenCalled();
  });

  it('returns individual photo IDs and their tags with filter and pagination parameters', async () => {
    vi.mocked(repo.searchDiscoveryPhotos).mockResolvedValue([
      {
        id: REVIEW_ID,
        portfolioId: PORTFOLIO_ID,
        caption: 'Window light',
        storagePath: 'photo.webp',
        width: 800,
        height: 600,
        ownerName: 'Mai',
        tags: [TAG],
      },
    ]);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: `/v1/photos?photographerId=${PHOTOGRAPHER_ID}&genre=portrait&tags=soft,warm&sort=oldest&page=2&pageSize=12`,
    });
    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([
      expect.objectContaining({ id: REVIEW_ID, portfolioId: PORTFOLIO_ID, tags: [TAG] }),
    ]);
    expect(repo.listTagsForImages).not.toHaveBeenCalled();
    expect(repo.searchDiscoveryPhotos).toHaveBeenCalledWith(expect.anything(), [
      '',
      null,
      expect.any(String),
      'portrait',
      null,
      ['soft', 'warm'],
      PHOTOGRAPHER_ID,
      null,
      'oldest',
      12,
      12,
    ]);
  });
});

describe('GET /v1/portfolio-media', () => {
  it('checks visibility on the source photo before serving a thumbnail or falling back', async () => {
    const sharp = (await import('sharp')).default;
    const image = await sharp({
      create: { width: 400, height: 250, channels: 3, background: '#526681' },
    })
      .png()
      .toBuffer();
    const fetch = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.pathname.endsWith('/portfolio_images')) {
        const path = url.searchParams.get('storage_path');
        return Response.json(
          path === 'eq.album/hidden.webp'
            ? []
            : [
                {
                  id: IMAGE_ID,
                  portfolios: {
                    photographers: { profiles: { user_name: 'mai' }, display_name: 'Mai' },
                    studios: null,
                  },
                },
              ],
        );
      }
      if (url.pathname.endsWith('/legacy_thumb.webp')) {
        return Response.json({ statusCode: '404', message: 'Object not found' }, { status: 400 });
      }
      return new Response(new Uint8Array(image), { headers: { 'content-type': 'image/webp' } });
    });
    vi.stubGlobal('fetch', fetch);
    const app = buildApp(
      envSchema.parse({
        LOG_LEVEL: 'silent',
        SUPABASE_URL: 'https://cloud.example.test',
        SUPABASE_ANON_KEY: 'public-test-key',
        SUPABASE_SERVICE_ROLE_KEY: 'server-test-key',
      }),
    );
    try {
      const hidden = await app.inject('/v1/portfolio-media?size=thumb&path=album/hidden.webp');
      expect(hidden.statusCode).toBe(404);
      expect(fetch).toHaveBeenCalledTimes(1);

      const preview = await app.inject('/v1/portfolio-media?size=thumb&path=album/visible.webp');
      expect(preview.statusCode).toBe(200);
      expect(preview.headers['content-type']).toBe('image/webp');
      expect(fetch.mock.calls[2][0].toString()).toMatch(/\/visible_thumb\.webp$/);

      const legacy = await app.inject('/v1/portfolio-media?size=thumb&path=album/legacy.webp');
      expect(legacy.statusCode).toBe(200);
      expect(await sharp(legacy.rawPayload).metadata()).toMatchObject({
        format: 'webp',
        width: 320,
      });
      expect(fetch.mock.calls[4][0].toString()).toMatch(/\/legacy_thumb\.webp$/);
      expect(fetch.mock.calls[5][0].toString()).toMatch(/\/legacy\.webp$/);
      expect(fetch).toHaveBeenCalledTimes(6);
      const storedUrl =
        'https://cloud.example.test/storage/v1/object/public/portfolio-images/album/old.png';
      const absolute = await app.inject(
        '/v1/portfolio-media?' + new URLSearchParams({ path: storedUrl }),
      );
      expect(absolute.statusCode).toBe(200);
      expect(absolute.headers['content-disposition']).toContain('.webp');
      expect(await sharp(absolute.rawPayload).metadata()).toMatchObject({
        format: 'webp',
        width: 400,
      });
      expect(fetch.mock.calls.at(-1)?.[0].toString()).toMatch(/\/album\/old\.png$/);
      const card = await app.inject('/v1/portfolio-media?size=preview&path=album/visible.webp');
      expect(card.statusCode).toBe(200);
      expect(fetch.mock.calls.at(-1)?.[0].toString()).toMatch(/\/album\/visible\.webp$/);
      expect(await sharp(card.rawPayload).metadata()).toMatchObject({ width: 400 });
      const before = fetch.mock.calls.length;
      await app.inject('/v1/portfolio-media?size=preview&path=album/visible.webp');
      expect(fetch).toHaveBeenCalledTimes(before + 1);
      expect(fetch.mock.calls.at(-1)?.[0].toString()).toContain('/portfolio_images?');
    } finally {
      await app.close();
      vi.unstubAllGlobals();
    }
  });
});

describe('GET /v1/portfolios/:id', () => {
  it('requests a focused photo and rejects one outside the visible album', async () => {
    vi.mocked(repo.findPortfolioById).mockResolvedValue(OWNED_PORTFOLIO);
    vi.mocked(repo.isPortfolioProviderVisible).mockResolvedValue(true);
    vi.mocked(repo.listPortfolioImages).mockResolvedValue([IMAGE_ROW]);
    vi.mocked(repo.listTagsForImages).mockResolvedValue(new Map());
    const app = await buildTestApp();
    try {
      const url = '/v1/portfolios/' + PORTFOLIO_ID + '?photoId=';
      expect((await app.inject({ method: 'GET', url: url + IMAGE_ID })).statusCode).toBe(200);
      expect(repo.listPortfolioImages).toHaveBeenCalledWith(
        expect.anything(),
        PORTFOLIO_ID,
        IMAGE_ID,
      );
      expect((await app.inject({ method: 'GET', url: url + STUDIO_ID })).statusCode).toBe(404);
      expect((await app.inject({ method: 'GET', url: url + 'bad-id' })).statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it('returns published portfolio detail with images, provenance, and batched tags (200)', async () => {
    vi.mocked(repo.findPortfolioById).mockResolvedValue(OWNED_PORTFOLIO);
    vi.mocked(repo.isPortfolioProviderVisible).mockResolvedValue(true);
    vi.mocked(repo.listPortfolioImages).mockResolvedValue([IMAGE_ROW]);
    vi.mocked(repo.listTagsForImages).mockResolvedValue(new Map([[IMAGE_ID, [TAG]]]));

    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: `/v1/portfolios/${PORTFOLIO_ID}` });

    expect(res.statusCode).toBe(200);
    expect(repo.listTagsForImages).toHaveBeenCalledWith(expect.anything(), [IMAGE_ID]);
    expect(bodyData(res)).toMatchObject({
      portfolio: { id: PORTFOLIO_ID },
      images: [
        expect.objectContaining({
          id: IMAGE_ID,
          url: 'p/img1.jpg',
          width: 1200,
          height: 800,
          provenance: 'captured',
          tags: [TAG],
        }),
      ],
    });
  });

  it('returns 404 portfolio_not_found for a draft portfolio or when provider is hidden', async () => {
    vi.mocked(repo.findPortfolioById).mockResolvedValue({ ...OWNED_PORTFOLIO, status: 'draft' });

    const app = await buildTestApp();
    const draftRes = await app.inject({ method: 'GET', url: `/v1/portfolios/${PORTFOLIO_ID}` });
    expect(draftRes.statusCode).toBe(404);
    expect(draftRes.body).toContain('portfolio_not_found');

    vi.mocked(repo.findPortfolioById).mockResolvedValue(OWNED_PORTFOLIO);
    vi.mocked(repo.isPortfolioProviderVisible).mockResolvedValue(false);

    const hiddenProviderRes = await app.inject({
      method: 'GET',
      url: `/v1/portfolios/${PORTFOLIO_ID}`,
    });
    expect(hiddenProviderRes.statusCode).toBe(404);
    expect(hiddenProviderRes.body).toContain('portfolio_not_found');
  });
});

describe('POST /v1/portfolios, POST /v1/studios/:id/portfolios, PATCH & DELETE /v1/portfolios/:id', () => {
  it('creates a personal portfolio (201)', async () => {
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.insertPersonalPortfolio).mockResolvedValue(OWNED_PORTFOLIO);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: '/v1/portfolios',
      payload: PORTFOLIO_INPUT,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(201);
    expect(bodyData(res)).toMatchObject({ id: PORTFOLIO_ID, ownerType: 'photographer' });
  });

  it('creates a studio portfolio for a manager (201)', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.insertStudioPortfolio).mockResolvedValue({
      ...OWNED_PORTFOLIO,
      ownerType: 'studio',
      photographerId: null,
      studioId: STUDIO_ID,
    });

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: `/v1/studios/${STUDIO_ID}/portfolios`,
      payload: PORTFOLIO_INPUT,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(201);
    expect(bodyData(res)).toMatchObject({ ownerType: 'studio', studioId: STUDIO_ID });
  });

  it('updates an owned portfolio (200) and soft-deletes it (204)', async () => {
    vi.mocked(repo.findPortfolioOwnership).mockResolvedValue({
      id: PORTFOLIO_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
      status: 'published',
      publishedAt: '2026-11-13T00:00:00.000Z',
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.updatePortfolio).mockResolvedValue({ ...OWNED_PORTFOLIO, title: 'Updated' });

    const app = await buildTestApp();
    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/v1/portfolios/${PORTFOLIO_ID}`,
      payload: { ...PORTFOLIO_INPUT, title: 'Updated' },
      headers: AUTH,
    });
    expect(patchRes.statusCode).toBe(200);
    expect(bodyData(patchRes)).toMatchObject({ title: 'Updated' });

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/v1/portfolios/${PORTFOLIO_ID}`,
      headers: AUTH,
    });
    expect(delRes.statusCode).toBe(204);
    expect(repo.softDeletePortfolio).toHaveBeenCalledWith(expect.anything(), PORTFOLIO_ID);
  });
});

describe('POST /v1/portfolios/:id/images and PATCH /v1/portfolio-images/:id/tags', () => {
  it.each([
    ['POST', `/v1/portfolios/${PORTFOLIO_ID}/images`],
    ['PATCH', `/v1/portfolio-images/${IMAGE_ID}`],
  ] as const)('rejects an overlong caption with a field error on %s', async (method, url) => {
    const app = await buildTestApp();
    const caption = 'a'.repeat(301);
    const res = await app.inject({
      method,
      url,
      payload:
        method === 'POST'
          ? { storagePath: `user-1/${PORTFOLIO_ID}/new.webp`, caption }
          : { caption },
      headers: AUTH,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details).toEqual([
      expect.objectContaining({ field: 'caption', reason: 'too_big' }),
    ]);
    expect(repo.insertPortfolioImage).not.toHaveBeenCalled();
    await app.close();
  });

  it('attaches an image with provenance and tags to an owned portfolio (201)', async () => {
    vi.mocked(repo.findPortfolioOwnership).mockResolvedValue({
      id: PORTFOLIO_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
      status: 'published',
      publishedAt: '2026-11-13T00:00:00.000Z',
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.countExistingTags).mockResolvedValue(1);
    vi.mocked(repo.insertPortfolioImage).mockResolvedValue({
      ...IMAGE_ROW,
      storagePath: `user-1/${PORTFOLIO_ID}/new.webp`,
      caption: 'New frame',
      sortOrder: 1,
    });
    vi.mocked(repo.listTagsForImage).mockResolvedValue([TAG]);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: `/v1/portfolios/${PORTFOLIO_ID}/images`,
      payload: {
        storagePath: `user-1/${PORTFOLIO_ID}/new.webp`,
        caption: 'New frame',
        sortOrder: 1,
        provenance: 'captured',
        tagIds: [TAG.id],
      },
      headers: AUTH,
    });

    expect(res.statusCode).toBe(201);
    expect(repo.insertPortfolioImage).toHaveBeenCalledWith(
      expect.anything(),
      PORTFOLIO_ID,
      expect.objectContaining({ width: 1200, height: 800 }),
    );
    expect(bodyData(res)).toMatchObject({
      id: IMAGE_ID,
      url: `user-1/${PORTFOLIO_ID}/new.webp`,
      provenance: 'captured',
      tags: [TAG],
    });
  });

  it.each([
    'https://untrusted.example/image.webp',
    `other-user/${PORTFOLIO_ID}/image.webp`,
    `user-1/${STUDIO_ID}/image.webp`,
    `user-1/${PORTFOLIO_ID}/../image.webp`,
    `user-1/${PORTFOLIO_ID}/image_thumb.webp`,
  ])('rejects an image path outside the upload scope: %s', async (storagePath) => {
    vi.mocked(repo.findPortfolioOwnership).mockResolvedValue({
      id: PORTFOLIO_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
      status: 'published',
      publishedAt: null,
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: `/v1/portfolios/${PORTFOLIO_ID}/images`,
      payload: { storagePath, width: 1200, height: 800 },
      headers: AUTH,
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toContain('invalid_storage_path');
    expect(repo.insertPortfolioImage).not.toHaveBeenCalled();
  });

  it('returns a conflict without attaching a photo that matches another owner', async () => {
    vi.mocked(repo.findPortfolioOwnership).mockResolvedValue({
      id: PORTFOLIO_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
      status: 'draft',
      publishedAt: null,
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.matchesAnotherPortfolioOwner).mockResolvedValueOnce(true);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: `/v1/portfolios/${PORTFOLIO_ID}/images`,
      payload: { storagePath: `user-1/${PORTFOLIO_ID}/image.webp` },
      headers: AUTH,
    });
    expect(res.statusCode).toBe(409);
    expect(res.body).toContain('duplicate_portfolio_image');
    expect(repo.insertPortfolioImage).not.toHaveBeenCalled();
  });

  it('rejects invalid stored bytes before associating the image', async () => {
    vi.mocked(repo.findPortfolioOwnership).mockResolvedValue({
      id: PORTFOLIO_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
      status: 'published',
      publishedAt: null,
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    const { ApiError } = await import('../lib/errors.js');
    verifyUpload.mockRejectedValue(new ApiError(400, 'VALIDATION_ERROR', 'invalid_image'));
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: `/v1/portfolios/${PORTFOLIO_ID}/images`,
      payload: { storagePath: `user-1/${PORTFOLIO_ID}/image.webp` },
      headers: AUTH,
    });
    expect(res.statusCode).toBe(400);
    expect(repo.insertPortfolioImage).not.toHaveBeenCalled();
  });

  it('only lets the owner select a visible portfolio cover', async () => {
    vi.mocked(repo.findPortfolioImageOwnership).mockResolvedValue({
      imageId: IMAGE_ID,
      id: PORTFOLIO_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
      status: 'published',
      publishedAt: null,
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    const app = await buildTestApp();
    const choose = () =>
      app.inject({
        method: 'POST',
        url: `/v1/portfolio-images/${IMAGE_ID}/cover`,
        payload: {},
        headers: AUTH,
      });
    expect((await choose()).statusCode).toBe(204);
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(NONE);
    expect((await choose()).statusCode).toBe(403);
    vi.mocked(repo.findPortfolioImageOwnership).mockResolvedValue(undefined);
    expect((await choose()).statusCode).toBe(404);
  });

  it('authorizes photo moves and rejects moderated portfolios', async () => {
    vi.mocked(repo.findPortfolioImageOwnership).mockResolvedValue({
      imageId: IMAGE_ID,
      id: PORTFOLIO_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
      status: 'published',
      publishedAt: null,
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    const app = await buildTestApp();
    const move = () =>
      app.inject({
        method: 'POST',
        url: `/v1/portfolio-images/${IMAGE_ID}/move`,
        payload: { direction: 'earlier' },
        headers: AUTH,
      });
    expect((await move()).statusCode).toBe(204);
    expect(repo.movePortfolioImage).toHaveBeenCalledWith(
      expect.anything(),
      PORTFOLIO_ID,
      IMAGE_ID,
      'earlier',
    );
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(NONE);
    expect((await move()).statusCode).toBe(403);
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.findPortfolioImageOwnership).mockResolvedValue({
      imageId: IMAGE_ID,
      id: PORTFOLIO_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
      status: 'hidden',
      publishedAt: null,
    });
    expect((await move()).statusCode).toBe(409);
  });

  it('edits just the caption without replacing existing tags or provenance', async () => {
    vi.mocked(repo.findPortfolioImageOwnership).mockResolvedValue({
      imageId: IMAGE_ID,
      id: PORTFOLIO_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
      status: 'published',
      publishedAt: '2026-11-13T00:00:00.000Z',
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.listTagsForImage).mockResolvedValue([{ ...TAG, assignmentSource: 'ai' }]);
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/portfolio-images/${IMAGE_ID}`,
      payload: { caption: '  Áo dài  ' },
      headers: AUTH,
    });
    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([{ ...TAG, assignmentSource: 'ai' }]);
    expect(repo.editPortfolioImageDetails).toHaveBeenCalledWith(expect.anything(), IMAGE_ID, {
      caption: 'Áo dài',
    });
    expect(repo.replacePortfolioImageTags).not.toHaveBeenCalled();
  });

  it('replaces tags on an owned portfolio image (200)', async () => {
    vi.mocked(repo.findPortfolioImageOwnership).mockResolvedValue({
      imageId: IMAGE_ID,
      id: PORTFOLIO_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
      status: 'published',
      publishedAt: '2026-11-13T00:00:00.000Z',
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.countExistingTags).mockResolvedValue(1);
    vi.mocked(repo.listTagsForImage).mockResolvedValue([TAG]);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/portfolio-images/${IMAGE_ID}/tags`,
      payload: { tagIds: [TAG.id] },
      headers: AUTH,
    });

    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([TAG]);
  });

  it('returns 403 not_resource_owner when modifying tags on another user image', async () => {
    vi.mocked(repo.findPortfolioImageOwnership).mockResolvedValue({
      imageId: IMAGE_ID,
      id: PORTFOLIO_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
      status: 'published',
      publishedAt: '2026-11-13T00:00:00.000Z',
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(NONE);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/portfolio-images/${IMAGE_ID}/tags`,
      payload: { tagIds: [TAG.id] },
      headers: AUTH,
    });

    expect(res.statusCode).toBe(403);
    expect(res.body).toContain('not_resource_owner');
  });
});

// ---------- 102e: Invitations, Members, Resources & Add-ons ----------

const INVITATION_ID = '77777777-7777-4777-8777-777777777777';
const RESOURCE_ID = '88888888-8888-4888-8888-888888888888';
const ADDON_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TARGET_USER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const INVITATION: StudioInvitation = {
  id: INVITATION_ID,
  studioId: STUDIO_ID,
  recipientUserId: TARGET_USER_ID,
  photographerId: PHOTOGRAPHER_ID,
  role: 'photographer',
  status: 'pending',
  invitedBy: USER_ID,
  respondedAt: null,
  createdAt: '2026-11-14T00:00:00.000Z',
  updatedAt: '2026-11-14T00:00:00.000Z',
};

const RESOURCE: StudioResource = {
  id: RESOURCE_ID,
  studioId: STUDIO_ID,
  name: 'Cyclorama Wall A',
  type: 'room',
  description: '6m x 8m white cyc',
  isActive: true,
  createdAt: '2026-11-14T00:00:00.000Z',
  updatedAt: '2026-11-14T00:00:00.000Z',
};

const ADDON: ServiceAddOn = {
  id: ADDON_ID,
  serviceId: SERVICE_ID,
  name: 'Extra 10 Retouched Photos',
  description: 'High-end skin retouching',
  price: 500000,
  isActive: true,
  createdAt: '2026-11-14T00:00:00.000Z',
  updatedAt: '2026-11-14T00:00:00.000Z',
};

describe('Studio invitations (/v1/me/invitations, POST /v1/studios/:id/invitations, PATCH /v1/invitations/:id)', () => {
  it('limits sent invitation history to managers of the requested studio', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const sent = {
      id: INVITATION.id,
      role: INVITATION.role,
      status: INVITATION.status,
      createdAt: INVITATION.createdAt,
      displayName: 'Lan',
      userName: 'lan',
      avatarPath: 'lan.webp',
    };
    vi.mocked(repo.listStudioInvitations).mockResolvedValue([sent]);
    const app = await buildTestApp();
    const request = {
      method: 'GET' as const,
      url: `/v1/studios/${STUDIO_ID}/invitations`,
      headers: AUTH,
    };
    expect((await app.inject(request)).statusCode).toBe(403);
    expect(repo.listStudioInvitations).not.toHaveBeenCalled();
    expect(bodyData(await app.inject(request))).toEqual([sent]);
    expect(repo.listStudioInvitations).toHaveBeenCalledWith(expect.anything(), STUDIO_ID);
  });

  it('lists pending invitations for the caller (200)', async () => {
    vi.mocked(repo.listPendingInvitationsForUser).mockResolvedValue([
      { ...INVITATION, studioName: 'Daylight Studio', inviterName: 'Khai' },
    ]);

    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/v1/me/invitations', headers: AUTH });

    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toEqual([
      expect.objectContaining({ id: INVITATION_ID, studioName: 'Daylight Studio' }),
    ]);
  });

  it('creates an invitation when caller is a studio manager (201)', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.findPhotographerUserId).mockResolvedValue(TARGET_USER_ID);
    vi.mocked(repo.isStudioMember).mockResolvedValue(false);
    vi.mocked(repo.hasPendingStudioInvitation).mockResolvedValue(false);
    vi.mocked(repo.insertStudioInvitation).mockResolvedValue(INVITATION);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: `/v1/studios/${STUDIO_ID}/invitations`,
      payload: { photographerId: PHOTOGRAPHER_ID, role: 'photographer' },
      headers: AUTH,
    });

    expect(res.statusCode).toBe(201);
    expect(bodyData(res)).toMatchObject({ id: INVITATION_ID, status: 'pending' });
  });

  it('blocks both invitation roles and legacy invitations for clients', async () => {
    vi.mocked(repo.isStudioProfessional).mockResolvedValue(false);
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.findStudioInvitee).mockResolvedValue({
      userId: TARGET_USER_ID,
      photographerId: null,
    });
    const app = await buildTestApp();
    for (const role of ['manager', 'photographer']) {
      const response = await app.inject({
        method: 'POST',
        url: `/v1/studios/${STUDIO_ID}/invitations`,
        headers: AUTH,
        payload: { userId: TARGET_USER_ID, role },
      });
      expect(response.statusCode).toBe(404);
    }
    expect(repo.insertStudioInvitation).not.toHaveBeenCalled();
    expect(
      bodyData(await app.inject({ method: 'GET', url: '/v1/me/invitations', headers: AUTH })),
    ).toEqual([]);
    vi.mocked(repo.findInvitationWithRecipient).mockResolvedValue({
      ...INVITATION,
      recipientUserId: 'user-1',
      photographerId: null,
      role: 'manager',
    });
    for (const status of ['accepted', 'declined']) {
      const response = await app.inject({
        method: 'PATCH',
        url: `/v1/invitations/${INVITATION_ID}`,
        headers: AUTH,
        payload: { status },
      });
      expect(response.statusCode).toBe(403);
    }
    expect(repo.respondPendingInvitation).not.toHaveBeenCalled();
    expect(repo.insertStudioMember).not.toHaveBeenCalled();
  });

  it('invites an existing manager without a photographer profile only as manager', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.findStudioInvitee).mockResolvedValue({
      userId: TARGET_USER_ID,
      photographerId: null,
    });
    vi.mocked(repo.isStudioMember).mockResolvedValue(false);
    vi.mocked(repo.hasPendingStudioInvitation).mockResolvedValue(false);
    vi.mocked(repo.insertStudioInvitation).mockResolvedValue({
      ...INVITATION,
      photographerId: null,
      role: 'manager',
    });
    const app = await buildTestApp();
    const url = `/v1/studios/${STUDIO_ID}/invitations`;
    const manager = await app.inject({
      method: 'POST',
      url,
      headers: AUTH,
      payload: { userId: TARGET_USER_ID, role: 'manager' },
    });
    expect(manager.statusCode).toBe(201);
    expect(bodyData(manager)).toMatchObject({
      recipientUserId: TARGET_USER_ID,
      role: 'manager',
      photographerId: null,
    });
    expect(repo.insertStudioInvitation).toHaveBeenCalledWith(
      expect.anything(),
      STUDIO_ID,
      'user-1',
      {
        recipientUserId: TARGET_USER_ID,
        photographerId: null,
        role: 'manager',
      },
    );
    const photographer = await app.inject({
      method: 'POST',
      url,
      headers: AUTH,
      payload: { userId: TARGET_USER_ID, role: 'photographer' },
    });
    expect(photographer.statusCode).toBe(422);
    expect(repo.insertStudioInvitation).toHaveBeenCalledTimes(1);
  });

  it('lets only the invited professional accept studio management', async () => {
    const invitation = { ...INVITATION, photographerId: null, role: 'manager' } as const;
    vi.mocked(repo.findInvitationWithRecipient)
      .mockResolvedValueOnce(invitation)
      .mockResolvedValueOnce({ ...invitation, recipientUserId: 'user-1' });
    vi.mocked(repo.respondPendingInvitation).mockResolvedValue({
      ...invitation,
      status: 'accepted',
    });
    const app = await buildTestApp();
    const request = {
      method: 'PATCH' as const,
      url: `/v1/invitations/${INVITATION_ID}`,
      headers: AUTH,
      payload: { status: 'accepted' },
    };
    expect((await app.inject(request)).statusCode).toBe(403);
    expect(repo.insertStudioMember).not.toHaveBeenCalled();
    expect((await app.inject(request)).statusCode).toBe(200);
    expect(repo.insertStudioMember).toHaveBeenCalledWith(
      expect.anything(),
      STUDIO_ID,
      'user-1',
      'manager',
    );
  });

  it('rechecks an active photographer profile even if the recipient manages another studio', async () => {
    vi.mocked(repo.findInvitationWithRecipient).mockResolvedValue({
      ...INVITATION,
      recipientUserId: 'user-1',
    });
    vi.mocked(repo.findStudioInvitee).mockResolvedValue({ userId: 'user-1', photographerId: null });
    const app = await buildTestApp();
    const result = await app.inject({
      method: 'PATCH',
      url: `/v1/invitations/${INVITATION_ID}`,
      payload: { status: 'accepted' },
      headers: AUTH,
    });
    expect(result.statusCode).toBe(403);
    expect(repo.respondPendingInvitation).not.toHaveBeenCalled();
    expect(repo.insertStudioMember).not.toHaveBeenCalled();
  });

  it('accepts a pending invitation and adds the user to studio_members (200)', async () => {
    vi.mocked(repo.findStudioInvitee).mockResolvedValue({
      userId: 'user-1',
      photographerId: PHOTOGRAPHER_ID,
    });
    vi.mocked(repo.findInvitationWithRecipient).mockResolvedValue({
      ...INVITATION,
      recipientUserId: 'user-1',
    });
    vi.mocked(repo.respondPendingInvitation).mockResolvedValue({
      ...INVITATION,
      status: 'accepted',
      respondedAt: '2026-11-14T01:00:00.000Z',
    });

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/invitations/${INVITATION_ID}`,
      payload: { status: 'accepted' },
      headers: AUTH,
    });

    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toMatchObject({ status: 'accepted' });
    expect(repo.insertStudioMember).toHaveBeenCalledWith(
      expect.anything(),
      STUDIO_ID,
      'user-1',
      'photographer',
    );
  });

  it('allows a studio manager to revoke a pending invitation (200)', async () => {
    vi.mocked(repo.findInvitationWithRecipient).mockResolvedValue({
      ...INVITATION,
      recipientUserId: TARGET_USER_ID,
    });
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.respondPendingInvitation).mockResolvedValue({
      ...INVITATION,
      status: 'revoked',
      respondedAt: '2026-11-14T01:00:00.000Z',
    });

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/invitations/${INVITATION_ID}`,
      payload: { status: 'revoked' },
      headers: AUTH,
    });

    expect(res.statusCode).toBe(200);
    expect(bodyData(res)).toMatchObject({ status: 'revoked' });
  });

  it('prevents double-accept when two concurrent PATCH /v1/invitations/:id requests race', async () => {
    vi.mocked(repo.findStudioInvitee).mockResolvedValue({
      userId: 'user-1',
      photographerId: PHOTOGRAPHER_ID,
    });
    vi.mocked(repo.findInvitationWithRecipient).mockResolvedValue({
      ...INVITATION,
      recipientUserId: 'user-1',
    });
    vi.mocked(repo.respondPendingInvitation)
      .mockResolvedValueOnce({
        ...INVITATION,
        status: 'accepted',
        respondedAt: '2026-11-14T01:00:00.000Z',
      })
      .mockResolvedValueOnce(undefined);

    const app = await buildTestApp();
    const [first, second] = await Promise.all([
      app.inject({
        method: 'PATCH',
        url: `/v1/invitations/${INVITATION_ID}`,
        payload: { status: 'accepted' },
        headers: AUTH,
      }),
      app.inject({
        method: 'PATCH',
        url: `/v1/invitations/${INVITATION_ID}`,
        payload: { status: 'accepted' },
        headers: AUTH,
      }),
    ]);

    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 409]);
    expect(repo.insertStudioMember).toHaveBeenCalledTimes(1);
  });
});

describe('Studio member role updates and removal guards', () => {
  it.each(['last_manager_protected', 'active_booking_assignments'])(
    'preserves membership on blocked departure (%s)',
    async (reason) => {
      vi.mocked(repo.findStudioMemberRole).mockResolvedValue('manager');
      vi.mocked(repo.hasOtherStudioManager).mockResolvedValue(reason !== 'last_manager_protected');
      vi.mocked(repo.hasActiveStudioBookingAssignments).mockResolvedValue(true);
      const app = await buildTestApp({ id: USER_ID, isVerified: true });
      const response = await app.inject({
        method: 'DELETE',
        url: `/v1/studios/${STUDIO_ID}/members/${USER_ID}`,
        headers: AUTH,
      });
      expect(response.statusCode).toBe(409);
      expect(response.body).toContain(reason);
      expect(repo.deleteStudioMember).not.toHaveBeenCalled();
    },
  );

  it.each(['PATCH', 'DELETE'] as const)(
    'rejects %s when the caller loses management rights while waiting for the member lock',
    async (method) => {
      let isManager = true;
      vi.mocked(repo.isStudioManager).mockImplementation(async () => isManager);
      vi.mocked(repo.lockStudioMembers).mockImplementation(async () => {
        isManager = false;
      });
      vi.mocked(repo.findStudioMemberRole).mockResolvedValue('photographer');
      const app = await buildTestApp();
      const res = await app.inject({
        method,
        url: `/v1/studios/${STUDIO_ID}/members/${TARGET_USER_ID}`,
        ...(method === 'PATCH' ? { payload: { role: 'manager' } } : {}),
        headers: AUTH,
      });
      expect(res.statusCode).toBe(403);
      expect(res.body).toContain('studio_manager_required');
      expect(repo.updateStudioMemberRole).not.toHaveBeenCalled();
      expect(repo.deleteStudioMember).not.toHaveBeenCalled();
    },
  );

  it('blocks demoting the last studio manager with 409 last_manager_protected', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.findStudioMemberRole).mockResolvedValue('manager');
    vi.mocked(repo.hasOtherStudioManager).mockResolvedValue(false);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/studios/${STUDIO_ID}/members/${TARGET_USER_ID}`,
      payload: { role: 'photographer' },
      headers: AUTH,
    });

    expect(res.statusCode).toBe(409);
    expect(res.body).toContain('last_manager_protected');
  });

  it('acquires studio member lock and blocks demoting the last manager under concurrent requests', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.findStudioMemberRole).mockResolvedValue('manager');
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.hasOtherStudioManager).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    vi.mocked(repo.updateStudioMemberRole).mockResolvedValue({
      studioId: STUDIO_ID,
      userId: TARGET_USER_ID,
      role: 'photographer',
      joinedAt: '2026-11-14T00:00:00.000Z',
      displayName: 'Member',
      userName: 'member',
      photographerId: PHOTOGRAPHER_ID,
    });

    const app = await buildTestApp();
    const [first, second] = await Promise.all([
      app.inject({
        method: 'PATCH',
        url: `/v1/studios/${STUDIO_ID}/members/${TARGET_USER_ID}`,
        payload: { role: 'photographer' },
        headers: AUTH,
      }),
      app.inject({
        method: 'PATCH',
        url: `/v1/studios/${STUDIO_ID}/members/${USER_ID}`,
        payload: { role: 'photographer' },
        headers: AUTH,
      }),
    ]);

    expect(repo.lockStudioMembers).toHaveBeenCalledTimes(2);
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 409]);
  });

  it('rejects a photographer role when the member has no photographer profile', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.findStudioMemberRole).mockResolvedValue('manager');
    vi.mocked(repo.hasOtherStudioManager).mockResolvedValue(true);
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(undefined);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/studios/${STUDIO_ID}/members/${TARGET_USER_ID}`,
      payload: { role: 'photographer' },
      headers: AUTH,
    });

    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('photographer_profile_required');
    expect(repo.updateStudioMemberRole).not.toHaveBeenCalled();
  });

  it('blocks removing a member with active studio booking assignments (409)', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.findStudioMemberRole).mockResolvedValue('photographer');
    vi.mocked(repo.hasActiveStudioBookingAssignments).mockResolvedValue(true);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'DELETE',
      url: `/v1/studios/${STUDIO_ID}/members/${TARGET_USER_ID}`,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(409);
    expect(res.body).toContain('active_booking_assignments');
  });

  it('allows a photographer member to leave their own studio', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(false);
    vi.mocked(repo.findStudioMemberRole).mockResolvedValue('photographer');
    vi.mocked(repo.hasActiveStudioBookingAssignments).mockResolvedValue(false);
    const app = await buildTestApp({ id: USER_ID, isVerified: true });
    const res = await app.inject({
      method: 'DELETE',
      url: `/v1/studios/${STUDIO_ID}/members/${USER_ID}`,
      headers: AUTH,
    });
    expect(res.statusCode).toBe(204);
    expect(repo.deleteStudioMember).toHaveBeenCalledWith(expect.anything(), STUDIO_ID, USER_ID);
  });

  it('removes a member when guards pass and returns 204', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.findStudioMemberRole).mockResolvedValue('photographer');
    vi.mocked(repo.hasActiveStudioBookingAssignments).mockResolvedValue(false);

    const app = await buildTestApp();
    const res = await app.inject({
      method: 'DELETE',
      url: `/v1/studios/${STUDIO_ID}/members/${TARGET_USER_ID}`,
      headers: AUTH,
    });

    expect(res.statusCode).toBe(204);
    expect(repo.deleteStudioMember).toHaveBeenCalledWith(
      expect.anything(),
      STUDIO_ID,
      TARGET_USER_ID,
    );
  });
});

describe('Studio resources and service add-ons', () => {
  it('requires studio manager to list resources and supports full CRUD', async () => {
    vi.mocked(repo.isStudioManager).mockResolvedValueOnce(false);

    const app = await buildTestApp();
    const forbiddenRes = await app.inject({
      method: 'GET',
      url: `/v1/studios/${STUDIO_ID}/resources`,
      headers: AUTH,
    });
    expect(forbiddenRes.statusCode).toBe(403);

    vi.mocked(repo.isStudioManager).mockResolvedValue(true);
    vi.mocked(repo.listStudioResources).mockResolvedValue([RESOURCE]);
    vi.mocked(repo.insertStudioResource).mockResolvedValue(RESOURCE);
    vi.mocked(repo.findResourceStudioId).mockResolvedValue(STUDIO_ID);
    vi.mocked(repo.updateStudioResource).mockResolvedValue({ ...RESOURCE, name: 'Room B' });

    const listRes = await app.inject({
      method: 'GET',
      url: `/v1/studios/${STUDIO_ID}/resources`,
      headers: AUTH,
    });
    expect(listRes.statusCode).toBe(200);
    expect(bodyData(listRes)).toEqual([expect.objectContaining({ id: RESOURCE_ID })]);

    const createRes = await app.inject({
      method: 'POST',
      url: `/v1/studios/${STUDIO_ID}/resources`,
      payload: {
        name: 'Cyclorama Wall A',
        type: 'room',
        description: '6m x 8m white cyc',
        isActive: true,
      },
      headers: AUTH,
    });
    expect(createRes.statusCode).toBe(201);

    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/v1/resources/${RESOURCE_ID}`,
      payload: {
        name: 'Room B',
        type: 'room',
        description: '6m x 8m white cyc',
        isActive: true,
      },
      headers: AUTH,
    });
    expect(patchRes.statusCode).toBe(200);
    expect(bodyData(patchRes)).toMatchObject({ name: 'Room B' });

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/v1/resources/${RESOURCE_ID}`,
      headers: AUTH,
    });
    expect(delRes.statusCode).toBe(204);
    expect(repo.softDeleteStudioResource).toHaveBeenCalledWith(expect.anything(), RESOURCE_ID);
  });

  it('lists active public add-ons for a visible service, returns 404 when hidden, and creates add-ons', async () => {
    vi.mocked(repo.listActivePublicServiceAddOns).mockResolvedValueOnce([ADDON]);

    const app = await buildTestApp();
    const listRes = await app.inject({
      method: 'GET',
      url: `/v1/services/${SERVICE_ID}/add-ons`,
    });
    expect(listRes.statusCode).toBe(200);
    expect(bodyData(listRes)).toEqual([expect.objectContaining({ id: ADDON_ID })]);

    vi.mocked(repo.listActivePublicServiceAddOns).mockResolvedValueOnce(NONE);
    const hiddenRes = await app.inject({
      method: 'GET',
      url: `/v1/services/${SERVICE_ID}/add-ons`,
    });
    expect(hiddenRes.statusCode).toBe(404);

    vi.mocked(repo.findServiceOwnership).mockResolvedValue({
      id: SERVICE_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.insertServiceAddOn).mockResolvedValue(ADDON);

    const createRes = await app.inject({
      method: 'POST',
      url: `/v1/services/${SERVICE_ID}/add-ons`,
      payload: {
        name: 'Extra 10 Retouched Photos',
        description: 'High-end skin retouching',
        price: 500000,
        isActive: true,
      },
      headers: AUTH,
    });
    expect(createRes.statusCode).toBe(201);
    expect(bodyData(createRes)).toMatchObject({ id: ADDON_ID, price: 500000 });
  });

  it('restricts add-on management to the service owner and allows updates of inactive add-ons', async () => {
    vi.mocked(repo.findServiceOwnership).mockResolvedValue({
      id: SERVICE_ID,
      photographerId: PHOTOGRAPHER_ID,
      studioId: null,
    });
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(PHOTOGRAPHER_ID);
    vi.mocked(repo.listOwnedServiceAddOns).mockResolvedValue([{ ...ADDON, isActive: false }]);
    vi.mocked(repo.updateServiceAddOn).mockResolvedValue({ ...ADDON, isActive: false });
    const app = await buildTestApp();
    const list = await app.inject({
      method: 'GET',
      url: `/v1/me/services/${SERVICE_ID}/add-ons`,
      headers: AUTH,
    });
    expect(list.statusCode).toBe(200);
    expect(bodyData(list)).toEqual([expect.objectContaining({ isActive: false })]);
    const payload = {
      name: ADDON.name,
      description: ADDON.description,
      price: ADDON.price,
      isActive: false,
    };
    const update = await app.inject({
      method: 'PATCH',
      url: `/v1/services/${SERVICE_ID}/add-ons/${ADDON_ID}`,
      headers: AUTH,
      payload,
    });
    expect(update.statusCode).toBe(200);
    expect(repo.updateServiceAddOn).toHaveBeenCalledWith(
      expect.anything(),
      SERVICE_ID,
      ADDON_ID,
      payload,
    );
    vi.mocked(repo.findPhotographerIdByUser).mockResolvedValue(NONE);
    vi.mocked(repo.updateServiceAddOn).mockClear();
    const denied = await app.inject({
      method: 'PATCH',
      url: `/v1/services/${SERVICE_ID}/add-ons/${ADDON_ID}`,
      headers: AUTH,
      payload,
    });
    expect(denied.statusCode).toBe(403);
    expect(repo.updateServiceAddOn).not.toHaveBeenCalled();
  });
});
