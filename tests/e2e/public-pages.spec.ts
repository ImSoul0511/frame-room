import { expect, test } from '@playwright/test';
import { expectReadableText } from './text-contrast';

for (const [width, language, theme] of [
  [1280, 'vi', 'light'],
  [375, 'vi', 'dark'],
  [320, 'en', 'light'],
] as const) {
  test(`information pages and section links at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(
      ({ language, theme }) => {
        localStorage.setItem('frameroom.language', language);
        localStorage.setItem('frameroom.theme', theme);
      },
      { language, theme },
    );
    await page.goto('/about');
    for (const topic of ['about', 'support', 'community', 'privacy']) {
      if (topic !== 'about') await page.locator(`.info-navigation a[href="/${topic}"]`).click();
      const current = page.locator('.info-navigation a[aria-current="page"]');
      await expect(current).toHaveAttribute('href', '/' + topic);
      await expectReadableText(current);
      await expect(page.locator('.info-page h1')).toBeVisible();
      const photo = page.locator('.info-page header img').first();
      await expect
        .poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBeGreaterThan(0);
      await expectReadableText(page.locator('.info-page header p').last());
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      if (topic === 'about' || topic === 'support') {
        await page.screenshot({ path: `.artifacts/info-${topic}-${width}.png`, fullPage: true });
      }
      if (topic !== 'about') {
        const contents = page.locator('.guide-contents a');
        const sections = page.locator('.guide-sections section');
        await expect(contents).toHaveCount(await sections.count());
        await contents.nth(1).click();
        await expect(sections.nth(1).locator('h2')).toBeInViewport();
        await expect(page.locator('.guide-sections section:target')).toHaveAttribute(
          'id',
          `${topic}-1`,
        );
      }
    }
  });
}

for (const [type, width] of [
  ['photographer', 1280],
  ['studio', 375],
] as const) {
  test(`featured photos stop before the ${type} calendar and preserve the project`, async ({
    page,
  }) => {
    const id = '11111111-1111-4111-8111-111111111111';
    const profile = type === 'photographer' ? 'mai' : id;
    const path = type === 'photographer' ? '/v1/photographers/by-username?*' : '/v1/studios/' + id;
    await page.setViewportSize({ width, height: 760 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => localStorage.setItem('frameroom.language', 'vi'));
    await page.route('**' + path, (route) =>
      route.fulfill({
        json: {
          data: {
            userName: 'mai',
            provider: {
              id,
              type,
              displayName: 'Mai',
              city: 'Đà Nẵng',
              genres: ['portrait'],
              styles: [],
              bio: 'Chân dung',
              ratingAvg: null,
              priceFrom: null,
            },
            services: [],
            portfolios: [],
            reviews: [],
          },
        },
      }),
    );
    await page.route('**/availability*', (route) =>
      route.fulfill({ json: { data: { availabilityPublic: false, slots: [] } } }),
    );
    const requests: URLSearchParams[] = [];
    await page.route('**/v1/photos?*', (route) => {
      const search = new URL(route.request().url()).searchParams;
      requests.push(search);
      return route.fulfill({
        json: {
          data: Array.from({ length: 7 }, (_, index) => ({
            id: 'image-' + index,
            portfolioId: 'album',
            caption: 'Portrait ' + index,
            url: '/src/assets/genres/portrait.webp',
            width: 1600,
            height: 2400,
            preview: { url: '/src/assets/genres/portrait2.webp', width: 800 },
            thumbnailUrl: '/small.webp',
            tags: [],
          })),
        },
      });
    });
    await page.goto(`/providers/${type}/${profile}?project=keep-me`);
    await expect(page.locator('.featured-works .discovery-photo')).toHaveCount(6);
    expect(requests[0].get('pageSize')).toBe('7');
    const tabs = page.locator('.profile-tabs button');
    await page.evaluate(() => window.scrollTo(0, 250));
    await tabs.nth(1).click();
    await expect(tabs.nth(1)).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    await tabs.first().click();
    await expect(tabs.first()).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    await page.locator('a[href="#availability"]').click();
    await expect(page.locator('#availability h2')).toBeInViewport();
    await expect(page.locator('.load-more')).toHaveCount(0);
    expect(requests).toHaveLength(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({ path: `.artifacts/featured-${width}.png`, fullPage: true });
    await page.getByRole('link', { name: 'Xem tất cả ảnh' }).click();
    await expect(page.locator('.discovery-photo')).toHaveCount(7);
    expect(requests.at(-1)?.get(type + 'Id')).toBe(id);
    expect(new URL(page.url()).searchParams.get('project')).toBe('keep-me');
  });
}

test('Explore uses the larger preview and falls back to the original on error', async ({
  page,
}) => {
  const original = '/src/assets/genres/portrait.webp';
  const preview = '/src/assets/genres/portrait2.webp';
  await page.route('**/unavailable.webp', (route) => route.abort());
  await page.route('**/v1/photos?*', (route) =>
    route.fulfill({
      json: {
        data: [preview, '/unavailable.webp'].map((url, index) => ({
          id: 'photo-' + index,
          portfolioId: 'album',
          caption: 'Photo ' + index,
          url: original,
          preview: { url, width: 800 },
          thumbnailUrl: '/small.webp',
          width: 1600,
          height: 2400,
          tags: [],
        })),
      },
    }),
  );
  await page.goto('/explore?mode=style');
  const photos = page.locator('.discovery-photo img');
  const loaded = (index: number) =>
    photos
      .nth(index)
      .evaluate(
        (image: HTMLImageElement) => image.naturalWidth && new URL(image.currentSrc).pathname,
      );
  await expect.poll(() => loaded(0)).toBe(preview);
  await expect.poll(() => loaded(1)).toBe(original);
});
