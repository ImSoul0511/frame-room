import { test, expect } from '@playwright/test';

for (const width of [1280, 375]) {
  test(`individual photos and tag popup at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => localStorage.setItem('frameroom.language', 'en'));
    const requests: URLSearchParams[] = [];
    await page.route('**/v1/tags', (route) =>
      route.fulfill({
        json: {
          data: [
            {
              id: 'soft',
              name: 'Soft light',
              aliases: ['Ánh sáng dịu'],
              slug: 'soft',
              kind: 'mood',
            },
          ],
        },
      }),
    );
    await page.route('**/v1/photos?*', (route) => {
      requests.push(new URL(route.request().url()).searchParams);
      return route.fulfill({
        json: {
          data: [0, 1, 2].map((index) => ({
            id: `photo-${index}`,
            portfolioId: 'same-album',
            caption: `Portrait ${index}`,
            url: '/src/assets/genres/portrait.webp',
            tags: [],
          })),
        },
      });
    });
    const albumRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/v1/portfolios/same-album'))
        albumRequests.push(new URL(request.url()).search);
    });
    await page.route('**/v1/portfolios/same-album*', (route) =>
      route.fulfill({
        json: {
          data: {
            portfolio: {
              id: 'same-album',
              title: 'Window stories',
              description: 'Portraits in natural light.',
              ownerName: 'Mai',
              ownerType: 'photographer',
              photographerId: '11111111-1111-4111-8111-111111111111',
              studioId: null,
              genre: 'portrait',
              status: 'published',
            },
            images: [0, 1, 2].map((index) => ({
              id: `photo-${index}`,
              caption: `Portrait ${index}`,
              url: '/src/assets/genres/portrait.webp',
              tags: [{ id: 'soft', name: 'Soft light', slug: 'soft' }],
              width: index === 0 ? 800 : undefined,
              height: index === 0 ? 1200 : undefined,
              crewCredits: 'Photography by Mai',
            })),
          },
        },
      }),
    );
    await page.goto('/inspiration');
    const providerId = '11111111-1111-4111-8111-111111111111';
    await page.route('**/v1/photographers/by-username?*', (route) =>
      route.fulfill({
        json: {
          data: {
            userName: 'mai',
            provider: {
              id: providerId,
              type: 'photographer',
              displayName: 'Mai',
              city: 'Hồ Chí Minh',
              district: '',
              genres: ['portrait'],
              styles: [],
              bio: 'Portrait photography',
              priceFrom: null,
              ratingAvg: null,
              reviewCount: 0,
            },
            services: [],
            portfolios: [],
            reviews: [],
          },
        },
      }),
    );
    await page.route('**/availability', (route) =>
      route.fulfill({ json: { data: { availabilityPublic: false, slots: [] } } }),
    );
    const photos = page.locator('.discovery-photo');
    await expect(photos).toHaveCount(3);
    await expect(photos.first()).toHaveCSS('border-top-width', '0px');
    const controls = await Promise.all([
      page.locator('.photo-genre-filter').boundingBox(),
      page.locator('.tag-filter-trigger').boundingBox(),
      page.locator('.collection-toolbar > .fr-selector-field').boundingBox(),
    ]);
    // All three controls share the same baseline, including narrow screens.
    const bottoms = controls.map((box) => box!.y + box!.height);
    expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThan(2);
    await page.getByRole('button', { name: /Filter by tag/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('searchbox').fill('anh sang diu');
    await dialog.getByRole('button', { name: 'Soft light', exact: true }).click();
    expect(requests.at(-1)?.has('tags')).toBe(false);
    await dialog.getByRole('button', { name: 'Apply filters' }).click();
    await expect.poll(() => requests.at(-1)?.get('tags')).toBe('soft');
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(dialog).toHaveCount(0);
    await page.getByLabel('Sort by', { exact: true }).click();
    await page.getByRole('option', { name: /Oldest/ }).click();
    await expect.poll(() => requests.at(-1)?.get('sort')).toBe('oldest');
    await photos.first().click();
    await expect(page).toHaveURL(/\/portfolios\/same-album\/photos\/photo-0$/);
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/inspiration(?:\?|$)/);
    await expect(photos.first()).toBeVisible();
    await page.goto('/portfolios/same-album/photos/photo-0');
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.locator('.photo-detail-visual img')).toHaveAttribute('src', /portrait.webp/);
    const detailImage = page.locator('.photo-detail-visual img');
    await expect
      .poll(() =>
        detailImage.evaluate((img: HTMLImageElement) => {
          if (!img.naturalHeight) return Infinity;
          const frame = img.parentElement!.getBoundingClientRect();
          return Math.abs(frame.width - (frame.height * img.naturalWidth) / img.naturalHeight);
        }),
      )
      .toBeLessThan(1);
    await expect(page.locator('.photo-detail-copy h1')).toHaveText('Portrait 0');
    await expect(page.locator('.photo-detail-copy')).not.toContainText('Dimensions');
    await expect(page.locator('.photo-detail-album')).toContainText('Window stories');
    await expect(page.locator('.photo-detail-album a').last()).toHaveAttribute(
      'href',
      '/portfolios/same-album',
    );
    expect(albumRequests.at(-1)).toBe('?photoId=photo-0');
    await page.getByRole('link', { name: 'Soft light', exact: true }).click();
    await expect.poll(() => requests.at(-1)?.get('photographerId')).toBe(providerId);
    expect(requests.at(-1)?.get('tags')).toBe('soft');
    await page.getByRole('button', { name: /Only photos by this provider/ }).click();
    await expect(page).toHaveURL('/inspiration?tags=soft');
    await page.goto('/portfolios/same-album/photos/photo-0');
    await page.reload();
    await expect(page.locator('.photo-detail-copy h1')).toHaveText('Portrait 0');
    await page.screenshot({ path: `.artifacts/photo-detail-${width}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.goto('/inspiration');
    await expect(photos).toHaveCount(3);
    await page.screenshot({ path: `.artifacts/photo-discovery-${width}.png`, fullPage: true });
    await page.goto('/genres/portrait');
    await page.locator('.search-start').scrollIntoViewIfNeeded();
    await expect(photos).toHaveCount(3);
    await expect.poll(() => requests.at(-1)?.get('genre')).toBe('portrait');
    await page.goto('/explore?mode=style');
    await expect(photos).toHaveCount(3);
    await page.goto('/explore?mode=style&q=window+light');
    await expect(photos).toHaveCount(3);
    await expect.poll(() => requests.at(-1)?.get('q')).toBe('window light');
    await expect.poll(() => requests.at(-1)?.get('sort')).toBe('relevance');
    expect(requests.at(-1)?.has('tag')).toBe(false);
    await page.getByLabel('Sort by', { exact: true }).click();
    await page.getByRole('option', { name: /Oldest/ }).click();
    await expect.poll(() => requests.at(-1)?.get('sort')).toBe('oldest');
    const exploreRadius = await photos
      .first()
      .evaluate((tile) => getComputedStyle(tile).borderRadius);
    const exploreGap = await page
      .locator('.discovery-photo-grid')
      .evaluate((grid) => getComputedStyle(grid).columnGap);
    const exploreColumns = await page
      .locator('.discovery-photo-grid')
      .evaluate((grid) => getComputedStyle(grid).getPropertyValue('--photo-columns'));
    const serviceId = '22222222-2222-4222-8222-222222222222';
    await page.route(`**/v1/services/${serviceId}`, (route) =>
      route.fulfill({
        json: {
          data: {
            service: {
              id: serviceId,
              name: 'Portrait session',
              genre: 'portrait',
              ownerType: 'photographer',
              price: 400000,
              durationMinutes: 60,
              photoCount: 20,
              retouchedCount: 5,
            },
            provider: { id: providerId, displayName: 'Mai', type: 'photographer' },
            portfolios: [
              {
                id: 'same-album',
                title: 'Window stories',
                previews: [
                  {
                    id: 'photo-0',
                    caption: 'Portrait 0',
                    url: '/src/assets/genres/portrait.webp',
                    width: 800,
                    height: 1200,
                  },
                  {
                    id: 'photo-1',
                    caption: 'Portrait 1',
                    url: '/src/assets/genres/portrait.webp',
                    width: 1200,
                    height: 800,
                  },
                ],
              },
            ],
            addOns: [],
          },
        },
      }),
    );
    await page.goto(`/services/${serviceId}?project=fit-preview`);
    const examples = page.locator('.service-example-album .discovery-photo-grid');
    const tiles = examples.locator('.discovery-photo');
    await expect(tiles).toHaveCount(2);
    await expect(examples).toHaveCSS('column-gap', exploreGap);
    await expect(examples).toHaveCSS('--photo-columns', exploreColumns.trim());
    await expect(tiles.first()).toHaveCSS('border-radius', exploreRadius);
    await expect(tiles.first().locator('img')).toHaveCSS('object-fit', 'cover');
    await expect(async () => {
      const bounds = await tiles.first().boundingBox();
      expect(bounds!.width / bounds!.height).toBeCloseTo(800 / 1200);
    }).toPass({ timeout: 5000 });
    await expect(tiles.first()).toHaveAttribute(
      'href',
      '/portfolios/same-album/photos/photo-0?project=fit-preview',
    );
    await page.goto('/portfolios/same-album?project=fit-preview');
    const albumGrid = page.locator('.album-photo-grid');
    const albumPhotos = albumGrid.locator('.discovery-photo');
    await expect(albumPhotos).toHaveCount(3);
    await expect(albumGrid).toHaveCSS('column-gap', exploreGap);
    await expect(albumPhotos.first()).toHaveCSS('border-radius', exploreRadius);
    await expect(albumPhotos.nth(1).locator('img')).toHaveCSS('object-fit', 'contain');
    await expect(albumPhotos.nth(1).locator('img')).toHaveCSS('border-radius', exploreRadius);
    const albumPhotoBounds = await albumPhotos.first().boundingBox();
    expect(albumPhotoBounds!.width / albumPhotoBounds!.height).toBeCloseTo(800 / 1200);
    const background = await albumPhotos
      .first()
      .evaluate((tile) => getComputedStyle(tile).background);
    await albumPhotos.first().hover();
    await expect(albumPhotos.first()).toHaveCSS('background', background);
    await expect(albumPhotos.first().locator('.discovery-photo-caption')).toHaveCount(0);
    await albumPhotos.first().focus();
    await expect(albumPhotos.first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/portfolios\/same-album\/photos\/photo-0\?project=fit-preview$/);
    await page.goto('/providers/photographer/mai');
    await expect(page.locator('.profile-main .discovery-photo')).toHaveCount(3);
    await expect.poll(() => requests.at(-1)?.get('photographerId')).toBe(providerId);
    await expect(page.getByRole('heading', { name: 'Availability', exact: true })).toBeVisible();
    await expect(
      page.getByText(
        'This photographer has not shared their availability. Get in touch to arrange a suitable time.',
      ),
    ).toBeVisible();
    await page.route('**/v1/photographers/*/availability', (route) =>
      route.fulfill({
        json: {
          data: {
            availabilityPublic: true,
            slots: [
              {
                start: '2030-12-07T02:00:00Z',
                end: '2030-12-07T04:00:00Z',
                available: true,
                availablePhotographers: 1,
              },
              {
                start: '2030-12-08T02:00:00Z',
                end: '2030-12-08T04:00:00Z',
                available: true,
                availablePhotographers: 1,
              },
              {
                start: '2030-12-07T04:00:00Z',
                end: '2030-12-07T06:00:00Z',
                available: false,
                availablePhotographers: 0,
              },
            ],
          },
        },
      }),
    );
    await page.reload();
    const free = page.locator('.availability-slot[data-available=true]');
    const busy = page.locator('.availability-slot[data-available=false]');
    await expect(free).toContainText('09:00–11:00');
    await expect(free).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Ask about this time' })).toHaveCount(1);
    await expect(busy).toBeDisabled();
    await expect(free.getByRole('button', { name: 'Choose this service' })).toHaveCount(0);
    await expect(busy).toContainText('11:00–13:00');
    await expect(busy).toContainText('Photographer busy');
    const dates = page.locator('.availability-dates button');
    await dates.nth(1).click();
    await expect(dates.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(busy).toHaveCount(0);
    await expect(page.locator('#availability button[aria-pressed=true]')).toHaveCount(2);
    if (width === 1280) {
      await page.route(`**/v1/studios/${providerId}`, (route) =>
        route.fulfill({
          json: {
            data: {
              provider: {
                id: providerId,
                type: 'studio',
                displayName: 'Daylight Studio',
                city: 'Hanoi',
                genres: ['portrait', 'wedding'],
                styles: [],
                bio: '',
                priceFrom: null,
                ratingAvg: null,
                reviewCount: 0,
              },
              services: [],
              portfolios: [],
              reviews: [],
            },
          },
        }),
      );
      await page.route(`**/v1/studios/${providerId}/availability?*`, (route) => {
        const query = new URL(route.request().url()).searchParams;
        expect(query.has('crew')).toBe(false);
        return route.fulfill({
          json: {
            data: {
              availabilityPublic: true,
              slots: [
                {
                  start: '2030-12-07T02:00:00Z',
                  end: '2030-12-07T04:00:00Z',
                  available: true,
                  availablePhotographers: query.get('genre') === 'wedding' ? 1 : 3,
                },
              ],
            },
          },
        });
      });
      await page.goto(`/providers/studio/${providerId}`);
      const studioSlot = page.locator('.availability-slot');
      await expect(studioSlot).toContainText('3 photographers free');
      await page.getByRole('combobox', { name: 'Genre', exact: true }).click();
      await page.getByRole('option', { name: 'Wedding', exact: true }).click();
      await expect(studioSlot).toContainText('1 photographer free');
      await page.getByRole('button', { name: 'Ask about this time' }).click();
      await expect(page).toHaveURL(/\/auth\?/);
      expect(new URL(page.url()).searchParams.get('next')).toContain('askGenre=wedding');
    }
  });
}

for (const path of ['/inspiration?', '/explore?mode=style&']) {
  test('photo pages stop after an exact multiple at ' + path, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const requested: number[] = [];
    await page.route('**/v1/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== '/v1/photos') return route.fulfill({ json: { data: [] } });
      const params = url.searchParams;
      const number = Number(params.get('page'));
      expect(params.get('q')).toBe('ánh sáng');
      expect(params.get('pagination')).toBe('explicit');
      expect(params.get('pageSize')).toBe('12');
      requested.push(number);
      const items = Array.from({ length: 12 }, (_, index) => ({
        id: 'picture-' + (number === 2 && index === 0 ? 11 : (number - 1) * 12 + index),
        portfolioId: 'demo',
        caption: 'Ảnh ' + index,
        url: '/src/assets/genres/portrait.webp',
        tags: [],
      }));
      return route.fulfill({ json: { data: { items, hasMore: number === 1 } } });
    });
    await page.goto(path + 'q=' + encodeURIComponent('ánh    sáng'.normalize('NFD')));
    const photos = page.locator('.discovery-photo');
    await expect(photos).toHaveCount(12);
    await page.locator('.load-more').scrollIntoViewIfNeeded();
    await expect(photos).toHaveCount(23);
    await expect(page.getByText('You have seen all matching results.')).toBeVisible();
    await expect(page.locator('.load-more')).toHaveCount(0);
    expect(requested).toEqual([1, 2]);
  });
}

test('styles reuses the same public pictures as the photo feed', async ({ page }) => {
  let count = 0;
  await page.route('**/v1/**', async (route) => {
    if (new URL(route.request().url()).pathname !== '/v1/photos')
      return route.fulfill({ json: { data: [] } });
    count++;
    return route.fulfill({
      json: {
        data: {
          items: [
            {
              id: 'test',
              portfolioId: 'demo',
              caption: 'Portrait',
              url: '/src/assets/genres/portrait.webp',
              tags: [],
            },
          ],
          hasMore: false,
        },
      },
    });
  });
  await page.goto('/inspiration');
  await expect(page.locator('.discovery-photo')).toHaveCount(1);
  await page.locator('.primary-navigation').getByRole('link', { name: 'Explore' }).click();
  await page.getByRole('button', { name: 'Styles', exact: true }).click();
  await expect(page.locator('.discovery-results .discovery-photo')).toHaveCount(1);
  await expect(page.locator('.discovery-results')).toHaveAttribute('aria-busy', 'false');
  expect(count).toBe(1);
});
