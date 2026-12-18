import { expect, test } from '@playwright/test';

const photographer = {
  id: 'person',
  type: 'photographer',
  displayName: 'Linh Nguyễn',
  userName: 'linh.nguyen',
  bio: 'Lưu giữ những khoảnh khắc tự nhiên và câu chuyện của riêng bạn.',
  city: 'Hồ Chí Minh',
  district: '',
  genres: ['portrait', 'wedding'],
  styles: [],
  priceFrom: null,
  ratingAvg: null,
  reviewCount: 0,
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameroom.language', 'vi'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

for (const width of [1280, 375]) {
  test(`photographers remain visible across every page at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const requestedPages: number[] = [];
    const detailRequests: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/v1/photographers/'))
        detailRequests.push(request.url());
    });
    await page.route('**/v1/explore?*', async (route) => {
      const params = new URL(route.request().url()).searchParams;
      const number = Number(params.get('page'));
      requestedPages.push(number);
      expect(params.get('pageSize')).toBe('12');
      await route.fulfill({
        json: {
          data: Array.from({ length: number === 3 ? 1 : 12 }, (_, index) => ({
            ...photographer,
            id: `person-${(number - 1) * 12 + index}`,
            displayName: `Linh Nguyễn ${(number - 1) * 12 + index + 1}`,
          })),
        },
      });
    });
    await page.goto('/explore?project=project-1');
    const cards = page.locator('.directory-card-photographer');
    await expect(cards).toHaveCount(12);
    const more = page.getByRole('button', { name: 'Xem thêm nhiếp ảnh gia', exact: true });
    await expect(more).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Xem thêm bộ ảnh' })).toHaveCount(0);
    await expect(cards.first()).toContainText('Hồ Chí Minh');
    await expect(cards.first()).toContainText(photographer.bio);
    await expect(cards.first().getByRole('link').last()).toHaveAttribute(
      'href',
      '/providers/photographer/linh.nguyen?project=project-1',
    );
    await page.screenshot({ path: `.artifacts/discovery-${width}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await more.scrollIntoViewIfNeeded();
    await expect(cards).toHaveCount(24);
    await more.scrollIntoViewIfNeeded();
    await expect(cards).toHaveCount(25);
    await expect(page.getByText('Bạn đã xem hết kết quả phù hợp.')).toBeVisible();
    await expect(more).toHaveCount(0);
    expect(requestedPages).toEqual([1, 2, 3]);
    expect(detailRequests).toEqual([]);
  });
}

test('mobile search keeps the draft price and shows a result in the first viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route('**/v1/**', (route) =>
    route.fulfill({
      json: {
        data: new URL(route.request().url()).pathname === '/v1/explore' ? [photographer] : [],
      },
    }),
  );
  await page.goto('/explore');
  const tile = page.locator('.directory-card').first();
  await expect(tile).toBeVisible();
  const top = await tile.evaluate((el) => el.getBoundingClientRect().top);
  expect(top).toBeLessThan(812);
  await page.locator('.mobile-filters-toggle').click();
  const maxPrice = page.locator('#discovery-filters').getByLabel('Giá tối đa', { exact: false });
  await maxPrice.fill('550000');
  await expect(maxPrice).toHaveValue('550.000');
  const search = page.locator('#discovery-sidebar-query');
  await search.fill('Linh');
  await search.press('Enter');
  await expect.poll(() => new URL(page.url()).searchParams.get('priceMax')).toBe('550000');
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('Linh');
  await expect(page.locator('#discovery-filters')).toBeHidden();
});

test('a stationary pagination sentinel continues loading and recovers from failure', async ({
  page,
}) => {
  let failed = false;
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.route('**/v1/explore?*', async (route) => {
    const number = Number(new URL(route.request().url()).searchParams.get('page'));
    if (number === 2 && !failed) {
      failed = true;
      return route.fulfill({
        status: 503,
        json: { error: { code: 'UNAVAILABLE', message: '', details: [] } },
      });
    }
    return route.fulfill({
      json: {
        data: Array.from({ length: number === 4 ? 1 : 12 }, (_, index) => ({
          ...photographer,
          id: `${number}-${index}`,
        })),
      },
    });
  });
  await page.goto('/explore');
  // Keep the sentinel in view as results append, reproducing the observer stall.
  await page.addStyleTag({
    content: '.directory-grid { height: 80px; overflow: auto; }',
  });
  const retry = page.locator('.load-more button');
  await retry.scrollIntoViewIfNeeded();
  await expect(retry).toHaveText('Kiểm tra lại');
  await expect(page.locator('.directory-card-photographer')).toHaveCount(12);
  await retry.click();
  await expect(page.locator('.directory-card-photographer')).toHaveCount(37);
  await expect(page.locator('.load-more')).toHaveCount(0);
});

test('Explore restores loaded pages when returning before the results expire', async ({ page }) => {
  const requestedPages: number[] = [];
  const now = Date.now();
  let refreshing = false;
  let resumeRefresh!: () => void;
  const refreshGate = new Promise<void>((resolve) => {
    resumeRefresh = resolve;
  });
  await page.addInitScript(() => localStorage.setItem('frameroom.language', 'en'));
  await page.clock.setFixedTime(now);
  await page.route('**/v1/explore?*', async (route) => {
    const number = Number(new URL(route.request().url()).searchParams.get('page'));
    requestedPages.push(number);
    if (refreshing) await refreshGate;
    return route.fulfill({
      json: {
        data: Array.from({ length: number === 1 ? 12 : 1 }, (_, index) => ({
          ...photographer,
          id: `${number}-${index}`,
          displayName: `${refreshing ? 'Updated provider' : 'Provider'} ${number}-${index}`,
        })),
      },
    });
  });
  await page.route(/\/v1\/(photographers|studios)\/[^/?]+$/, (route) =>
    route.fulfill({ json: { data: { portfolios: [] } } }),
  );
  await page.route('**/v1/photos?*', (route) => route.fulfill({ json: { data: [] } }));

  await page.goto('/explore');
  await page.getByRole('button', { name: 'Show more photographers' }).scrollIntoViewIfNeeded();
  const results = page.locator('.discovery-results');
  const cards = results.locator('.directory-card');
  await expect(cards).toHaveCount(13);

  const navigation = page.locator('.primary-navigation');
  await navigation.getByRole('link', { name: 'Home' }).click();
  await expect(results).toHaveCount(0);
  await navigation.getByRole('link', { name: 'Explore' }).click();
  await expect(cards).toHaveCount(13);
  await page.getByRole('button', { name: 'Styles', exact: true }).click();
  await expect(results.locator('.empty-state')).toBeVisible();
  await page.getByRole('button', { name: 'Photographers & Studios' }).click();
  await expect(cards).toHaveCount(13);
  await expect(results).toHaveAttribute('aria-busy', 'false');
  expect(requestedPages).toEqual([1, 2]);

  await navigation.getByRole('link', { name: 'Home' }).click();
  await expect(results).toHaveCount(0);
  await page.clock.setFixedTime(now + 61_000);
  refreshing = true;
  try {
    await navigation.getByRole('link', { name: 'Explore' }).click();
    await expect.poll(() => requestedPages).toEqual([1, 2, 1]);
    await expect(results.getByRole('heading', { name: 'Provider 2-0', exact: true })).toBeVisible();
    await expect(results.locator('.loading')).toHaveCount(0);
  } finally {
    resumeRefresh();
  }
  await expect(results.getByRole('heading', { name: 'Updated provider 2-0' })).toBeVisible();
});

test('search, genre filters, reset, and style mode use their own results', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const searches: URLSearchParams[] = [];
  const portfolios: URLSearchParams[] = [];
  await page.route('**/v1/explore?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    searches.push(params);
    const data =
      params.get('q') === 'nobody'
        ? []
        : [{ ...photographer, displayName: params.has('genre') ? 'Portrait provider' : 'Linh' }];
    return route.fulfill({ json: { data } });
  });
  await page.route('**/v1/tags', (route) =>
    route.fulfill({
      json: {
        data: [
          {
            id: 'soft',
            name: 'Soft light',
            nameVi: 'Ánh sáng dịu',
            slug: 'soft-light',
            category: 'mood',
          },
          { id: 'vintage', name: 'Vintage', nameVi: 'Hoài cổ', slug: 'vintage', category: 'style' },
        ],
      },
    }),
  );
  await page.route('**/v1/photos?*', (route) => {
    portfolios.push(new URL(route.request().url()).searchParams);
    return route.fulfill({ json: { data: [] } });
  });
  await page.goto('/explore?project=project-1');
  await expect(page.locator('.discovery-sidebar .fr-required-field')).toHaveCount(0);
  const search = page.locator('.discovery-sidebar-search');
  await search.getByRole('combobox').fill('Linh');
  await search.getByRole('button').click();
  await expect.poll(() => searches.at(-1)?.get('q')).toBe('Linh');
  await page.locator('.discovery-sidebar').getByLabel('Thể loại', { exact: true }).click();
  await page.getByRole('option', { name: 'Chân dung', exact: true }).click();
  await page.getByRole('button', { name: 'Áp dụng bộ lọc' }).click();
  await expect.poll(() => searches.at(-1)?.get('genre')).toBe('portrait');
  await expect(
    page.locator('.discovery-results').getByRole('heading', { name: 'Portrait provider' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
  await expect(
    page.locator('.discovery-results').getByRole('heading', { name: 'Linh' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/project=project-1/);
  await search.getByRole('combobox').fill('nobody');
  await search.getByRole('combobox').press('Enter');
  await expect(page.locator('.discovery-results .empty-state')).toBeVisible();
  await search.getByRole('combobox').fill('');
  await search.getByRole('combobox').press('Enter');
  await page.getByRole('button', { name: 'Phong cách', exact: true }).click();
  await expect(page.locator('.discovery-results h2')).toHaveCount(0);
  await expect(page.locator('.directory-card-photographer')).toHaveCount(0);
  await expect(page.locator('.discovery-results .empty-state')).toBeVisible();
  await page.locator('.tag-filter-trigger').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ánh sáng dịu', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hoài cổ', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Áp dụng bộ lọc' }).click();
  await expect.poll(() => portfolios.at(-1)?.get('tags')).toBe('soft-light,vintage');
});

for (const width of [1280, 375]) {
  test('combined package search and cover framing at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.addInitScript(
      (dark) => localStorage.setItem('frameroom.theme', dark ? 'dark' : 'light'),
      width === 375,
    );
    const paramsList: URLSearchParams[] = [];
    await page.route('**/v1/explore?*', (route) => {
      const params = new URL(route.request().url()).searchParams;
      paramsList.push(params);
      return route.fulfill({
        json: {
          data: Array.from({ length: params.get('page') === '1' ? 12 : 1 }, (_, i) => ({
            ...photographer,
            id: params.get('page') + '-' + i,
            type: i % 2 ? 'studio' : 'photographer',
            coverPath: 'cover.webp',
            priceFrom: 450000,
          })),
        },
      });
    });
    await page.route('**/storage/v1/object/public/profile-covers/**', (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300"><rect width="900" height="300" fill="#345678"/><circle cx="90" cy="150" r="80" fill="#ffd27a"/></svg>',
      }),
    );
    const day = new Date(Date.now() + 31 * 3600000).toISOString().slice(0, 10);
    await page.goto(
      '/explore?genre=portrait&city=Hanoi&priceMin=300000&priceMax=500000&availableDate=' +
        day +
        '&availableHour=11&ratingMin=4&sort=price',
    );
    const cards = page.locator('.directory-featured[data-custom-cover=true]');
    await expect(cards.first()).toBeVisible();
    for (const index of [0, 1]) {
      const frame = cards.nth(index);
      const box = await frame.boundingBox();
      expect(box!.width / box!.height).toBeCloseTo(3, 1);
      await expect(frame.locator('img')).toHaveCSS('object-fit', 'contain');
    }
    await page.locator('.directory-card').last().scrollIntoViewIfNeeded();
    await expect.poll(() => paramsList.some((p) => p.get('page') === '2')).toBe(true);
    for (const params of paramsList)
      expect(Object.fromEntries(params)).toMatchObject({
        genre: 'portrait',
        city: 'Hanoi',
        priceMin: '300000',
        priceMax: '500000',
        ratingMin: '4',
        availableDate: day,
        availableHour: '11',
        sort: 'price',
      });
    await page.evaluate(() => window.scrollTo(0, 0));
    if (width === 375) await page.locator('.mobile-filters-toggle').click();
    const panel = page.locator('#discovery-filters');
    await page.screenshot({ path: '.artifacts/b2-search-' + width + '.png' });
    const max = panel.getByLabel(/Giá tối đa/);
    const rating = panel.getByLabel(/Đánh giá tối thiểu/);
    if (await rating.count())
      expect((await rating.first().boundingBox())!.y - (await max.boundingBox())!.y).toBeLessThan(
        125,
      );
    await max.fill('1000');
    await expect(panel.getByRole('alert')).toBeVisible();
    await panel.locator('button.text-button').last().click();
    await expect.poll(() => new URL(page.url()).searchParams.has('availableDate')).toBe(false);
  });
}

test('live catalog can reach every public photographer', async ({ page }) => {
  const people = new Set<string>();
  for (let number = 1; ; number++) {
    const response = await page.request.get(
      `${process.env.VITE_API_URL || 'http://127.0.0.1:4000'}/v1/photographers?page=${number}&pageSize=12`,
    );
    expect(response.ok()).toBe(true);
    const { data } = await response.json();
    for (const person of data) people.add(person.id);
    if (data.length < 12) break;
    expect(number).toBeLessThan(100);
  }
  await page.goto('/explore');
  const cards = page.locator('.directory-card-photographer');
  await expect(cards.first()).toBeVisible();
  while (await page.locator('.load-more').count()) {
    const all = page.locator('.directory-card');
    const before = await all.count();
    await page.locator('.load-more').scrollIntoViewIfNeeded();
    await expect
      .poll(
        async () => (await all.count()) > before || !(await page.locator('.load-more').count()),
        { timeout: 30000 },
      )
      .toBe(true);
  }
  await expect(cards).toHaveCount(people.size);
  const ids = await cards.evaluateAll((items) =>
    items.map((item) => item.getAttribute('data-provider-id')),
  );
  expect(new Set(ids)).toEqual(people);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: '.artifacts/discovery-live-desktop.png' });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.screenshot({ path: '.artifacts/discovery-live-mobile.png', fullPage: true });
});
