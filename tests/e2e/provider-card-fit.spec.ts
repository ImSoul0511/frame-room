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
  bio: 'Natural light photography.',
  city: '',
  district: '',
  genres: ['portrait'],
  styles: [],
  priceFrom: null,
  ratingAvg: null,
  reviewCount: 0,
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
        `/portfolios/album-${cover.id}?project=fit-preview`,
      );
      await card.locator('.media-card-image').focus();
      await expect(card.locator('.media-card-caption')).toHaveCSS('opacity', '1');
    }
    for (const index of [4, 5]) {
      await cards.nth(index).scrollIntoViewIfNeeded();
      await expect(
        cards.nth(index).locator(index === 4 ? '.directory-no-photo' : '.image-unavailable'),
      ).toBeVisible();
      await expect(cards.nth(index).locator('.directory-card-copy')).toBeVisible();
      const placeholder = await cards.nth(index).locator('.directory-featured').boundingBox();
      const reference = await cards.first().locator('.directory-featured').boundingBox();
      expect(Math.abs(placeholder!.height - reference!.height)).toBeLessThan(1);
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
