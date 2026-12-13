import { expect, test } from '@playwright/test';

const covers = [
  { id: 'tall', width: 1200, height: 6000 },
  { id: 'portrait', width: 2400, height: 3600 },
  { id: 'square', width: 4000, height: 4000 },
  { id: 'landscape', width: 6000, height: 2000 },
];
const providers = [...covers, { id: 'empty' }, { id: 'broken' }].map(({ id }, index) => ({
  id,
  type: index % 2 ? 'studio' : 'photographer',
  displayName: `Provider ${id}`,
  coverUrl: id === 'empty' ? null : `/__card-fit__/${id}.svg`,
  bio: 'Natural light photography.',
  city: '',
  district: '',
  genres: ['portrait'],
  styles: [],
  priceFrom: id === 'square' || id === 'landscape' ? 1500000 : null,
  ratingAvg: id === 'square' || id === 'landscape' ? 5 : null,
  reviewCount: id === 'square' || id === 'landscape' ? 1 : 0,
}));

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/v1/explore?*', (route) => route.fulfill({ json: { data: providers } }));
  await page.route(/\/v1\/(photographers|studios)\/[^/?]+$/, (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1);
    const provider = providers.find((item) => item.id === id);
    return route.fulfill({
      json: {
        data: {
          provider,
          services: [],
          reviews: [],
          portfolios:
            id === 'empty'
              ? []
              : [
                  {
                    id: `album-${id}`,
                    title: `Album ${id}`,
                    description: 'Portfolio cover caption.',
                    genre: 'portrait',
                    ownerType: provider?.type,
                    status: 'published',
                    studioId: null,
                    coverUrl: `/__card-fit__/${id}.svg`,
                  },
                ],
        },
      },
    });
  });
  await page.route('**/__card-fit__/*', (route) => {
    const cover = covers.find((item) => route.request().url().endsWith(`/${item.id}.svg`));
    return cover
      ? route.fulfill({
          contentType: 'image/svg+xml',
          body: `<svg xmlns="http://www.w3.org/2000/svg" width="${cover.width}" height="${cover.height}"><rect width="100%" height="100%" fill="#c4cfc6"/></svg>`,
        })
      : route.fulfill({ status: 404, body: '' });
  });
});

for (const width of [375, 1280]) {
  test(`Explore prioritizes the first cover and defers distant covers at ${width}px`, async ({
    page,
  }) => {
    const items = Array.from({ length: 11 }, (_, index) => ({
      ...providers[0],
      id: `cover-${index}`,
      coverUrl: `/__cover-loading__/${index}.svg`,
    }));
    const requests: string[] = [];
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/v1/explore?*', (route) => route.fulfill({ json: { data: items } }));
    await page.route('**/__cover-loading__/*', (route) => {
      requests.push(new URL(route.request().url()).pathname);
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"/>',
      });
    });

    await page.goto('/explore');
    const firstCover = page.locator('[data-provider-id="cover-0"] .directory-featured img');
    await expect(firstCover).toHaveAttribute('loading', 'eager');
    await expect(firstCover).toHaveAttribute('fetchpriority', 'high');
    await expect(firstCover).toHaveJSProperty('naturalWidth', 400);

    const lastCover = page.locator('[data-provider-id="cover-10"] .media-card-image');
    await expect(lastCover).toHaveAccessibleName(items[10].displayName);
    expect((await lastCover.boundingBox())!.y).toBeGreaterThan(1060);
    await expect(lastCover.locator('img')).toHaveCount(0);
    expect(requests).not.toContain(items[10].coverUrl);

    await lastCover.scrollIntoViewIfNeeded();
    await expect(lastCover.locator('img')).toHaveJSProperty('naturalWidth', 400);
    expect(requests).toContain(items[10].coverUrl);
  });
}

test('Explore aligns the price, rating and profile link on photographer and studio cards', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('frameroom.language', 'vi'));
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/explore');
  for (const [name, price] of [
    ['square', /Từ\s+1\.500\.000\s+₫\s*☆ 5\.0/],
    ['landscape', /Từ\s+1\.500\.000\s+₫\s*☆ 5\.0/],
    ['tall', 'Liên hệ báo giá'],
    ['portrait', 'Liên hệ báo giá'],
  ] as const) {
    const footer = page
      .locator('.directory-card')
      .filter({ hasText: `Provider ${name}` })
      .locator('.directory-card-footer');
    await expect(footer).toContainText(price);
    await expect(footer).not.toContainText('đánh giá');
    await expect(footer.getByRole('link', { name: 'Xem hồ sơ' })).toBeVisible();
    const centerSpread = await footer.evaluate((element) => {
      const centers = Array.from(element.children, (child) => {
        const { top, height } = child.getBoundingClientRect();
        return top + height / 2;
      });
      return Math.max(...centers) - Math.min(...centers);
    });
    expect(centerSpread).toBeLessThan(1);
  }
});

test('Explore prefers the profile cover and opens the provider profile', async ({ page }) => {
  test.skip(!process.env.VITE_SUPABASE_URL, 'Requires the configured image storage client.');
  const coverPath = 'fixture/profile-cover.webp';
  await page.route('**/v1/explore?*', (route) =>
    route.fulfill({ json: { data: [{ ...providers[0], coverPath }] } }),
  );
  await page.route('**/storage/v1/object/public/profile-covers/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="green"/></svg>',
    }),
  );
  await page.route('**/v1/photographers/tall', (route) =>
    route.fulfill({
      json: {
        data: {
          provider: providers[0],
          coverPath,
          services: [],
          reviews: [],
          portfolios: [{ id: 'album-tall', coverUrl: '/__card-fit__/tall.svg' }],
        },
      },
    }),
  );
  await page.goto('/explore');
  const imageLink = page
    .locator('.directory-card-photographer')
    .first()
    .locator('.media-card-image');
  await expect(imageLink.locator('img')).toHaveAttribute('src', new RegExp(coverPath));
  await expect(imageLink.locator('img')).toHaveJSProperty('naturalWidth', 600);
  await imageLink.click();
  await expect(page).toHaveURL('/providers/photographer/tall');
});

test('Explore crops covers to a consistent size aligned with provider details', async ({
  page,
}) => {
  await page.goto('/explore?project=fit-preview');
  const cards = page.locator('.directory-card');
  await expect(cards).toHaveCount(providers.length);

  for (const viewport of [
    { width: 1280, height: 900 },
    { width: 375, height: 900 },
    { width: 900, height: 400 },
  ]) {
    await page.setViewportSize(viewport);
    for (const [index, cover] of covers.entries()) {
      const card = cards.nth(index);
      await card.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          card.evaluate((node) => {
            const image = node.querySelector('img');
            if (!image?.complete || !image.naturalWidth) return false;
            const photo = image.getBoundingClientRect();
            const copy = node.querySelector('.directory-card-copy')!.getBoundingClientRect();
            const bounds = node.getBoundingClientRect();
            return {
              boundedHeight: photo.height <= Math.min(280, innerHeight * 0.42) + 1,
              frameRatio:
                Math.abs(photo.height - Math.min(photo.width * 0.75, 280, innerHeight * 0.42)) < 1,
              cover: getComputedStyle(image).objectFit === 'cover',
              matchingWidth: Math.abs(photo.width - copy.width) < 1,
              matchingLeft: Math.abs(photo.x - copy.x) < 1,
              touchingEdges: Math.abs(photo.y + photo.height - copy.y) < 1,
              noSidePadding: bounds.width - photo.width <= 2.1,
              photo: { x: photo.x, y: photo.y, width: photo.width, height: photo.height },
              copy: { x: copy.x, y: copy.y, width: copy.width, height: copy.height },
            };
          }),
        )
        .toMatchObject({
          boundedHeight: true,
          frameRatio: true,
          cover: true,
          matchingWidth: true,
          matchingLeft: true,
          touchingEdges: true,
          noSidePadding: true,
        });
      await expect(card.locator('.media-card-image')).toHaveAttribute(
        'href',
        `/providers/${providers[index].type}/${cover.id}?project=fit-preview`,
      );
      await card.locator('.media-card-image').focus();
      await expect(card.locator('.media-card-image')).toBeFocused();
      await expect(card.locator('.media-card-image')).toHaveAccessibleName(
        providers[index].displayName,
      );
    }
    for (const index of [4, 5]) {
      await cards.nth(index).scrollIntoViewIfNeeded();
      await expect(
        cards.nth(index).locator(index === 4 ? '.directory-no-photo' : '.image-unavailable'),
      ).toBeVisible();
      await expect(cards.nth(index).locator('.directory-card-copy')).toBeVisible();
      const placeholder = await cards.nth(index).locator('.directory-featured').boundingBox();
      const reference = await cards.first().locator('.directory-featured').boundingBox();
      if (viewport.width <= 760 && index === 4) {
        expect(placeholder!.height).toBeGreaterThanOrEqual(72);
        expect(placeholder!.height).toBeLessThan(reference!.height);
      } else expect(Math.abs(placeholder!.height - reference!.height)).toBeLessThan(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      scrollTo({ top: 0, behavior: 'instant' });
    });
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await page.screenshot({
      path: `.artifacts/provider-card-fit-${viewport.width}.png`,
      fullPage: true,
    });
  }
});
