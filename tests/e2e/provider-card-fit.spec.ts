import { chromium, expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { expectReadableText } from './text-contrast';

const covers = [
  { id: 'tall', width: 1200, height: 6000 },
  { id: 'portrait', width: 2400, height: 3600 },
  { id: 'square', width: 4000, height: 4000 },
  { id: 'landscape', width: 6000, height: 2000 },
  { id: 'panorama', width: 3600, height: 720 },
];
const longName = 'Ánh Sáng Phương Nam — Chân dung và câu chuyện ngày cưới';
const longUsername = 'anhsangphuongnam_photography';
const longBio =
  'Mỗi buổi chụp là một câu chuyện riêng, từ chân dung dưới ánh sáng tự nhiên đến những khoảnh khắc đáng nhớ bên gia đình. '
    .repeat(5)
    .trim();

const providers = [...covers, { id: 'empty' }, { id: 'broken' }].map(({ id }, index) => ({
  id,
  type: index % 2 ? 'studio' : 'photographer',
  displayName: `Provider ${id}`,
  coverUrl: id === 'empty' ? null : `/__card-fit__/${id}.svg`,
  bio:
    id === 'tall'
      ? longBio
      : id === 'empty' || id === 'landscape'
        ? ''
        : 'Natural light photography.',
  city: id === 'empty' ? '' : 'Hồ Chí Minh',
  district: '',
  genres: ['portrait'],
  styles: [],
  priceFrom: id === 'square' || id === 'landscape' ? 1500000 : null,
  ratingAvg: id === 'square' || id === 'landscape' ? 5 : null,
  reviewCount: id === 'square' || id === 'landscape' ? 1 : 0,
}));

function fixtureImage(width: number, height: number, palette: string[]) {
  const [sky, far, near] = palette;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 900 300" preserveAspectRatio="none">
    <rect width="900" height="300" fill="${sky}"/>
    <circle cx="695" cy="110" r="54" fill="#ffddab"/>
    <path d="M0 200 130 126 249 194 398 102 578 191 715 147 900 190V300H0Z" fill="${far}"/>
    <path d="M0 224Q154 182 312 236T612 229T900 223V300H0Z" fill="${near}"/>
    <rect width="28" height="300" fill="${near}"/><rect x="872" width="28" height="300" fill="${far}"/>
  </svg>`;
}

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
  await mockPortfolioCovers(page);
});

async function mockPortfolioCovers(page: Page) {
  await page.route('**/__card-fit__/*', (route) => {
    const cover = covers.find((item) => route.request().url().endsWith(`/${item.id}.svg`));
    return cover
      ? route.fulfill({
          contentType: 'image/svg+xml',
          body: fixtureImage(cover.width, cover.height, ['#aed3dd', '#587f80', '#345451']),
        })
      : route.fulfill({ status: 404, body: '' });
  });
}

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
    const centerSpread = await footer.locator('.directory-card-facts').evaluate((element) => {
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

async function prepareLayoutFixture(page: Page, language: 'en' | 'vi') {
  const items = providers.map((item) => {
    if (item.id === 'tall')
      return {
        ...item,
        coverUrl: null,
        coverPath: 'saved-photographer.svg',
        avatarPath: 'portrait-avatar.svg',
        displayName: longName,
        userName: longUsername,
        genres: ['portrait', 'wedding', 'fashion', 'event', 'product'],
        styles: ['Natural light', 'Editorial'],
      };
    if (item.id === 'portrait')
      return {
        ...item,
        coverUrl: null,
        coverPath: 'legacy-studio.svg',
        avatarPath: 'wide-avatar.svg',
      };
    if (item.id === 'landscape') return { ...item, coverUrl: null, coverPath: 'saved-studio.svg' };
    return item;
  });
  await page.addInitScript((locale) => {
    localStorage.setItem('frameroom.language', locale);
    localStorage.setItem('frameroom.theme', 'light');
  }, language);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/v1/explore?*', (route) => route.fulfill({ json: { data: items } }));
  await page.route('**/storage/v1/object/public/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const [width, height] =
      path.endsWith('/legacy-studio.svg') || path.endsWith('/portrait-avatar.svg')
        ? [560, 840]
        : [900, 300];
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: fixtureImage(width, height, ['#dbbfcc', '#a17787', '#624a69']),
    });
  });
}

async function inspectGrid(page: Page, columns: number) {
  const cards = page.locator('.discovery-results .directory-card');
  await expect(cards).toHaveCount(providers.length);
  for (const card of await cards.all()) await card.scrollIntoViewIfNeeded();
  await expect(cards.locator('.directory-featured img')).toHaveCount(covers.length);
  await expect(cards.nth(1).locator('.directory-featured')).toHaveAttribute(
    'data-legacy-cover',
    'true',
  );
  await expect(cards.locator('.directory-featured[data-legacy-cover]')).toHaveCount(1);
  await expect
    .poll(() =>
      cards
        .locator('.directory-featured img')
        .evaluateAll((images) =>
          images.every((image) => (image as HTMLImageElement).naturalWidth > 0),
        ),
    )
    .toBe(true);
  await page.evaluate(async () => {
    await document.fonts.ready;
    scrollTo({ top: 0, behavior: 'instant' });
  });
  const layout = await cards.evaluateAll((nodes) =>
    nodes.map((node) => {
      const bounds = node.getBoundingClientRect();
      const rect = (selector: string) => node.querySelector(selector)!.getBoundingClientRect();
      const frame = rect('.directory-featured');
      const copy = rect('.directory-card-copy');
      const avatar = rect('.directory-monogram');
      const image = node.querySelector<HTMLImageElement>('.directory-featured img');
      return {
        x: bounds.x,
        top: bounds.top,
        bottom: bounds.bottom,
        frameHeight: frame.height,
        frameWidth: frame.width,
        copyWidth: copy.width,
        copyTop: copy.top,
        frameBottom: frame.bottom,
        coverLinkHeight: rect('.directory-featured a').height,
        avatarHeight: avatar.height,
        avatarWidth: avatar.width,
        actionBottom: rect('.directory-profile-action').bottom,
        footerTop: rect('.directory-card-footer').top,
        overflow: node.scrollWidth > node.clientWidth + 1,
        image: image && {
          width: image.getBoundingClientRect().width,
          height: image.getBoundingClientRect().height,
          fit: getComputedStyle(image).objectFit,
          ratio: image.naturalWidth / image.naturalHeight,
        },
      };
    }),
  );
  expect(new Set(layout.map((card) => card.x)).size).toBe(columns);
  for (const [index, card] of layout.entries()) {
    const rowStart = layout[index - (index % columns)];
    expect(card.top).toBeCloseTo(rowStart.top, 1);
    expect(card.bottom).toBeCloseTo(rowStart.bottom, 1);
    expect(card.footerTop).toBeCloseTo(rowStart.footerTop, 1);
    expect(card.actionBottom).toBeCloseTo(rowStart.actionBottom, 1);
    expect(card.frameHeight).toBeCloseTo(layout[0].frameHeight, 1);
    expect(card.frameWidth / card.frameHeight).toBeCloseTo(3, 2);
    expect(card.frameWidth).toBeCloseTo(card.copyWidth, 1);
    expect(card.frameBottom).toBeCloseTo(card.copyTop, 1);
    expect(card.coverLinkHeight).toBeCloseTo(card.frameHeight, 1);
    expect(card.avatarHeight).toBeCloseTo(card.avatarWidth, 1);
    expect(card.avatarWidth).toBeCloseTo(layout[0].avatarWidth, 1);
    expect(card.overflow).toBe(false);
    if (card.image) {
      expect(card.image.width).toBeCloseTo(card.frameWidth, 1);
      expect(card.image.height).toBeCloseTo(card.frameHeight, 1);
      expect(card.image.fit).toBe([0, 1, 3].includes(index) ? 'contain' : 'cover');
      if ([0, 3].includes(index)) expect(card.image.ratio).toBe(3);
    }
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(1);
  return cards;
}

for (const language of ['en', 'vi'] as const) {
  test(`Explore aligns mixed provider cards in ${language}`, async ({ page }) => {
    await prepareLayoutFixture(page, language);
    await page.goto('/explore?project=fit-preview');
    for (const [width, columns] of [
      [1440, 3],
      [1024, 2],
      [768, 1],
      [375, 1],
      [320, 1],
    ]) {
      await page.setViewportSize({ width, height: 920 });
      const cards = await inspectGrid(page, columns);
      const first = cards.first();
      await expect(first.getByRole('heading', { name: longName })).toBeVisible();
      await expect(first.locator('.directory-username')).toHaveAttribute(
        'title',
        '@' + longUsername,
      );
      await expect(first.locator('.directory-username')).toHaveCSS('text-overflow', 'ellipsis');
      await expect(first.locator('.directory-bio')).toHaveCSS('-webkit-line-clamp', '2');
      await expect(cards.locator('.directory-no-photo')).toHaveCount(1);
      await expect(cards.locator('.image-unavailable')).toHaveCount(1);
      await expect(first.locator('.media-card-image')).toHaveAttribute(
        'href',
        `/providers/photographer/${longUsername}?project=fit-preview`,
      );
      if (width >= 768) {
        const controls = page.locator(
          '.discovery-sidebar :is(.discovery-sidebar-search, .fr-selector-control, .native-field > input)',
        );
        const heights = await controls.evaluateAll((elements) =>
          elements.map((el) => el.getBoundingClientRect().height),
        );
        expect(heights.length).toBeGreaterThan(3);
        expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
        const bounds = await first.boundingBox();
        await page.locator('.discovery-sidebar').evaluate((el) => {
          el.scrollTop = el.scrollHeight;
        });
        expect(await first.boundingBox()).toEqual(bounds);
        await page.locator('.discovery-sidebar').evaluate((el) => {
          el.scrollTop = 0;
        });
      }
      for (const theme of ['light', 'dark']) {
        if ((await page.locator('html').getAttribute('data-theme')) !== theme)
          await page.locator('.theme-switcher').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expectReadableText(first.locator('.directory-profile-action'));
        if ([1440, 1024, 375].includes(width)) {
          await page.screenshot({
            path: `.artifacts/explore-provider-grid-${language}-${width}-${theme}.png`,
            fullPage: true,
            animations: 'disabled',
          });
        }
      }
    }
    const first = page.locator('.directory-card').first();
    const more = first.locator('button.card-tag');
    await more.focus();
    await page.keyboard.press('Enter');
    const extra = page.locator('.directory-extra-tags');
    await expect(extra.getByRole('link', { name: 'Natural light', exact: true })).toHaveAttribute(
      'href',
      '/explore?q=Natural+light&project=fit-preview',
    );
    await expect(extra).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(extra).toBeHidden();
  });
}

test('Explore cover grid reflows at browser page zoom levels', async ({ browserName, baseURL }) => {
  test.skip(browserName !== 'chromium', 'Uses the Chromium page zoom setting.');
  const context = await chromium.launchPersistentContext('', {
    channel: process.env.FRAME_ROOM_E2E_CHANNEL === 'chrome' ? 'chrome' : 'chromium',
    baseURL,
    viewport: null,
    args: ['--window-size=1366,950', '--lang=en-US'],
  });
  try {
    const settings = context.pages()[0];
    await settings.goto('chrome://settings/appearance');
    const zoom = settings.locator('#zoomLevel');
    const page = await context.newPage();
    const devtools = await context.newCDPSession(page);
    await mockPortfolioCovers(page);
    await prepareLayoutFixture(page, 'en');
    await page.goto('/explore');
    const initial = await page.evaluate(() => ({ width: innerWidth, dpr: devicePixelRatio }));
    for (const [factor, columns] of [
      [1, 3],
      [1.25, 2],
      [1.5, 1],
    ]) {
      await zoom.selectOption(String(factor));
      await expect
        .poll(() => page.evaluate(() => devicePixelRatio))
        .toBeCloseTo(initial.dpr * factor, 2);
      await expect
        .poll(async () =>
          Math.abs((await page.evaluate(() => innerWidth)) - initial.width / factor),
        )
        .toBeLessThan(3);
      await inspectGrid(page, columns);
      // Capture the browser viewport directly so Playwright's full-page clip does not cut off zoomed pixels.
      const { data } = await devtools.send('Page.captureScreenshot', { format: 'png' });
      await writeFile(
        `.artifacts/explore-provider-grid-zoom-${factor * 100}.png`,
        Buffer.from(data, 'base64'),
      );
    }
  } finally {
    await context.close();
  }
});
