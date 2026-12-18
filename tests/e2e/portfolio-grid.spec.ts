import { expect, test } from '@playwright/test';

const userId = '11111111-1111-4111-8111-111111111111';
const pixel =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=';
test.beforeEach(async ({ page }) => {
  const authUrl = process.env.VITE_SUPABASE_URL;
  test.skip(!authUrl, 'Requires configured Auth client. Album requests use fixtures.');
  const authOrigin = new URL(authUrl!).origin;
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  await page.addInitScript(
    ({ key, session }) => {
      localStorage.setItem('frameroom.language', 'vi');
      localStorage.setItem(key, JSON.stringify(session));
    },
    {
      key: `sb-${new URL(authOrigin).hostname.split('.')[0]}-auth-token`,
      session: {
        access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: userId, exp: expiresAt })}.fixture`,
        refresh_token: 'fixture',
        expires_at: expiresAt,
        token_type: 'bearer',
        user: { id: userId, email: 'photographer@example.test', user_metadata: {} },
      },
    },
  );
  await page.route(`${authOrigin}/**`, (route) => route.abort());
});

test('viewer crosses the seven-photo preview boundary in album order', async ({ page }) => {
  const images = Array.from({ length: 9 }, (_, i) => ({
    id: 'p' + i,
    sortOrder: i,
    caption: 'Photo ' + i,
    width: 100,
    height: 100,
    url: `data:image/png;base64,${pixel}`,
    tags: [],
  }));
  await page.route('**/v1/**', (route) => {
    const url = new URL(route.request().url());
    const selected = url.searchParams.get('photoId');
    const subset = selected
      ? [...images]
          .sort((a, b) => Number(b.id === selected) - Number(a.id === selected))
          .slice(0, 7)
      : images;
    const data =
      url.pathname === '/v1/portfolios/album'
        ? {
            portfolio: {
              id: 'album',
              title: 'Album',
              ownerName: 'Lan',
              ownerType: 'photographer',
              photographerId: userId,
            },
            images: subset,
          }
        : url.pathname === '/v1/me'
          ? { id: userId, displayName: 'Lan', roles: ['client'] }
          : [];
    return route.fulfill({ json: { data } });
  });
  await page.goto('/portfolios/album/photos/p6');
  const viewer = page.getByRole('dialog');
  await expect(viewer).toContainText('7 / 9');
  for (const index of [7, 8, 0]) {
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL('/portfolios/album/photos/p' + index);
    await expect(viewer).toContainText(`${index + 1} / 9`);
  }
});

test('public album viewer preserves photo links and browser back', async ({ page }) => {
  const album = {
    id: 'album',
    title: 'Album',
    description: '',
    genre: 'portrait',
    status: 'published',
    ownerType: 'photographer',
    ownerName: 'Lan',
    photographerId: userId,
    studioId: null,
  };
  const images = ['one', 'two'].map((id) => ({
    id,
    url: `data:image/png;base64,${pixel}`,
    caption: id,
    width: 100,
    height: 100,
    tags: [],
  }));
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const data =
      path === '/v1/portfolios/album'
        ? { portfolio: album, images }
        : path === '/v1/me'
          ? { id: userId, displayName: 'Lan', roles: ['client'] }
          : [];
    return route.fulfill({ json: { data } });
  });
  await page.goto('/portfolios/album');
  await page.getByRole('button', { name: 'one', exact: true }).click();
  await expect(page).toHaveURL('/portfolios/album/photos/one');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/portfolios/album');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/portfolios/album/photos/one');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.screenshot({ path: '.artifacts/portfolio-photo-viewer-mobile.png' });
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click();
  await page.getByRole('link', { name: 'two', exact: true }).click();
  await expect(page).toHaveURL('/portfolios/album/photos/two');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(page).toHaveURL('/portfolios/album/photos/one');
});

test('studio switching scopes work and checks membership per studio', async ({ page }) => {
  await page.routeWebSocket('ws://localhost:5173/**', () => {});
  const first = '22222222-2222-4222-8222-222222222222';
  const second = '33333333-3333-4333-8333-333333333333';
  const studios = [
    { id: first, name: 'Amber House', role: 'manager', genres: ['portrait'] },
    { id: second, name: 'Blue Moon', role: 'photographer', genres: ['portrait'] },
  ];
  const managerRequests: string[] = [];
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me')
      data = {
        id: userId,
        displayName: 'Lan',
        roles: ['client', 'photographer', 'studio_manager'],
      };
    if (path === '/v1/me/studios') data = studios;
    if (path === '/v1/studios/' + second)
      data = {
        services: [{ id: second, name: 'Blue Moon portrait', price: 500000, durationMinutes: 45 }],
      };
    if (path === '/v1/creative-projects') {
      const query = new URL(route.request().url()).searchParams;
      if (query.has('studioId')) expect([first, second]).toContain(query.get('studioId'));
      data = studios.map((s) => ({ id: s.id, studioId: s.id, title: s.name + ' project' }));
    }
    if (path === '/v1/bookings') {
      const query = new URL(route.request().url()).searchParams;
      expect([first, second]).toContain(query.get('studioId'));
      if (query.get('studioStatus') === 'pending') {
        expect(query.get('studioId')).toBe(first);
        expect(query.get('studioStatus')).toBe('pending');
      }
      data = [first, second].map((id) => ({
        id,
        studioId: id,
        clientId: 'customer',
        serviceName: 'Portrait',
        status: id === first ? 'pending' : 'confirmed',
        scheduledStart: '2032-01-01T01:00:00Z',
        scheduledEnd: '2032-01-01T02:00:00Z',
      }));
    }
    if (path === '/v1/photographers/me') data = { id: userId };
    if (path === '/v1/me/services')
      data = studios.map((s) => ({
        studioId: s.id,
        id: s.id,
        name: s.name + ' package',
        price: 1000000,
      }));
    if (path.endsWith('/schedule')) data = { bookings: [], blocks: [] };
    if (path.endsWith('/dashboard'))
      data = { stats: { bookings: 9, completed: 3, completedValue: 1500000 } };
    if (path.startsWith('/v1/studios/' + second + '/') && !path.endsWith('/schedule'))
      managerRequests.push(path);
    if (path === '/v1/team-conversations')
      data = studios.map((s) => ({
        id: s.id,
        studioId: s.id,
        title: s.name + ' group',
        kind: 'studio_team',
      }));
    return route.fulfill({ json: { data } });
  });
  await page.goto('/portfolio');
  const switcher = page.getByRole('button', { name: 'Chuyển hồ sơ' });
  await switcher.click();
  await page
    .getByRole('dialog')
    .getByRole('link', { name: /Amber House/ })
    .click();
  const rail = page.locator('.studio-rail');
  await expect(rail).toContainText('Quản lý');
  await expect(page.locator('.studio-operations .stats-grid')).toContainText('9');
  await expect(page.locator('.studio-operations')).toContainText('Amber House project');
  await expect(page.locator('.studio-operations')).not.toContainText('Blue Moon project');
  await expect(
    page.locator(`.studio-operations a[href="/providers/studio/${first}"]`),
  ).toHaveAttribute('target', '_blank');
  await expect(page.getByRole('button', { name: 'Thêm gói', exact: true })).toHaveCount(0);
  await rail.getByRole('button', { name: 'Gói dịch vụ' }).click();
  await page.getByRole('button', { name: 'Thêm gói', exact: true }).click();
  await expect(page.getByRole('dialog').locator('form').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await rail.getByRole('button', { name: 'Yêu cầu đặt chụp' }).click();
  await expect(page.locator('.booking-card')).toHaveAttribute(
    'href',
    '/studio/' + first + '/bookings/' + first,
  );
  await rail.getByRole('button', { name: 'Gói dịch vụ' }).click();
  await expect(page.locator('.studio-service-grid')).toContainText('Amber House package');
  await expect(page.locator('.studio-service-grid')).not.toContainText('Blue Moon package');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Thêm gói', exact: true })).toBeVisible();
  await page.goto('/studio/' + first + '/portfolio/new');
  await expect(rail).toContainText('Amber House');
  await expect(page.locator('.portfolio-create-panel')).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await switcher.click();
  await page
    .getByRole('dialog')
    .getByRole('link', { name: /Blue Moon/ })
    .click();
  await expect(rail).toContainText('Blue Moon');
  await expect(page.locator('.studio-operations')).toContainText('Blue Moon project');
  await expect(page.locator('.studio-operations')).not.toContainText('Amber House project');
  await expect(page.locator('.studio-operations .stats-grid')).toHaveCount(0);
  await expect(
    page.locator(`.studio-operations a[href="/studio/${second}/bookings/${second}"]`),
  ).toBeVisible();
  await page.goto('/studio/' + second + '/portfolio/new');
  await expect(rail).toContainText('Blue Moon');
  await expect(page.locator('.portfolio-create-panel')).toHaveCount(0);
  await expect(rail.getByRole('button', { name: 'Yêu cầu đặt chụp' })).toHaveCount(0);
  await expect(page.locator('.studio-profile-header input[type=file]')).toHaveCount(0);
  await rail.getByRole('button', { name: 'Gói dịch vụ' }).click();
  await expect(page.locator('.studio-service-grid')).toContainText('Blue Moon portrait');
  await expect(page.getByRole('button', { name: 'Thêm gói', exact: true })).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(375);
  await page.goto('/studio/' + second + '?tab=messages');
  await expect(page.locator('.messenger-conversations')).toContainText('Blue Moon group');
  await expect(page.locator('.messenger-conversations')).not.toContainText('Amber House');
  const gap = await page
    .locator('.messenger-conversation')
    .first()
    .evaluate((row) => {
      const avatar = row.querySelector('.messenger-avatar')!.getBoundingClientRect();
      return (
        row.querySelector('.messenger-conversation-name')!.getBoundingClientRect().left -
        avatar.right
      );
    });
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(10);
  expect(managerRequests).toEqual([]);
  await page.getByRole('link', { name: 'Hồ sơ cá nhân' }).click();
  await expect(page).toHaveURL(/\/profile$/);
});

test('photographers create personal packages and manage them separately from studio services', async ({
  page,
}) => {
  // Avoid a Vite reload from the shared package watcher during form entry.
  await page.routeWebSocket('ws://localhost:5173/**', () => {});
  const provider = {
    id: userId,
    type: 'photographer',
    displayName: 'Mai',
    genres: ['portrait'],
    styles: [],
    ratingAvg: null,
    priceFrom: null,
  };
  const services: Record<string, unknown>[] = [
    { id: 'studio-service', ownerType: 'studio', name: 'Studio only' },
  ];
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me') {
      data = {
        id: userId,
        displayName: 'Mai',
        userName: 'mai',
        roles: ['client', 'photographer', 'studio_manager'],
      };
    } else if (path === '/v1/photographers/me') data = provider;
    else if (path === `/v1/photographers/${userId}`) {
      data = { provider, services: [], reviews: [], portfolios: [] };
    } else if (path === '/v1/photographers/by-username') {
      data = {
        provider: { ...provider, id: '22222222-2222-4222-8222-222222222222', displayName: 'Linh' },
        userName: 'linh',
        services: [],
        reviews: [],
        portfolios: [],
      };
    } else if (path === '/v1/me/services') data = services;
    else if (path === '/v1/services' && request.method() === 'POST') {
      const body = request.postDataJSON();
      expect(body).not.toHaveProperty('studioId');
      expect(body.price).toBe(2500000);
      const service = { ...body, id: userId, ownerType: 'photographer', photographerId: userId };
      services.push(service);
      data = service;
      return route.fulfill({ status: 201, json: { data } });
    }
    return route.fulfill({ json: { data } });
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/portfolio');
  const add = page.getByRole('button', { name: 'Thêm gói', exact: true });
  await expect(page.locator('a[href="/service-packages"]').first()).toBeVisible();
  await expect(add).toHaveCount(0);
  await page.locator('a[href="/service-packages"]').first().click();
  await expect(page).toHaveURL(/\/service-packages$/);
  await add.click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel(/^Tên gói dịch vụ/).fill('Chân dung cá nhân');
  const price = modal.getByLabel(/^Giá \(VND\)/);
  await expect(price).toHaveValue('1.500.000');
  await price.clear();
  await expect(price).toHaveValue('');
  await price.pressSequentially('2500000');
  await expect(price).toHaveValue('2.500.000');
  await price.press('Home');
  await price.press('ArrowRight');
  await price.press('ArrowRight');
  await price.press('Backspace');
  await expect(price).toHaveValue('500.000');
  await price.press('2');
  await expect(price).toHaveValue('2.500.000');
  await modal.getByRole('button', { name: 'Tạo gói dịch vụ' }).click();
  await expect(modal).toBeHidden();
  await expect(page.locator('.owned-service-card')).toHaveText([/Chân dung cá nhân/]);
  services[1].isActive = false;
  await page.goto('/profile?tab=services');
  await expect(add).toBeVisible();
  await expect(page.locator('.owned-service-card')).toHaveText([/Chân dung cá nhân/]);
  await expect(page.locator('.owned-service-status')).toHaveText('Tạm dừng');
  await expect(page.locator('.owned-service-card a[href^="/services/"]')).toHaveCount(1);
  await page.getByRole('link', { name: 'Chỉnh sửa gói' }).click();
  await expect(page.getByLabel(/^Tên gói dịch vụ/)).toHaveValue('Chân dung cá nhân');
  await expect(page.getByLabel(/^Giá \(VND\)/)).toHaveValue('2.500.000');
  await page.goto('/portfolio/services/' + userId + '/edit');
  await expect(page).toHaveURL('/service-packages/' + userId + '/edit');
  await page.goto('/providers/photographer/linh?tab=services');
  await expect(page.getByRole('heading', { name: 'Linh', exact: true })).toBeVisible();
  await expect(add).toHaveCount(0);
  await expect(page.locator('.owned-service-card')).toHaveCount(0);
});

test('portfolio covers recover and a batch upload retries only the failed attachment', async ({
  page,
}, testInfo) => {
  const album = {
    ownerType: 'photographer',
    photographerId: userId,
    genre: 'portrait',
    status: 'draft',
  };
  const albums = [
    {
      ...album,
      id: 'portrait',
      title: 'Ảnh dọc',
      description: '',
      coverUrl: '/fixture-cover/portrait.svg',
    },
    { ...album, id: 'empty', title: 'Album nháp', description: '', coverUrl: null },
    {
      ...album,
      id: 'landscape',
      title: 'Ảnh ngang',
      description: 'Ghi chú bộ ảnh',
      coverUrl: '/fixture-cover/landscape.svg',
    },
    {
      ...album,
      id: 'broken',
      title: 'Album ảnh lỗi',
      description: '',
      coverUrl: '/fixture-cover/missing.svg',
    },
    {
      ...album,
      id: 'fallback',
      title: 'Album còn ảnh',
      description: '',
      coverUrl: '/fixture-cover/missing.svg',
    },
  ];
  const uploaded: { storagePath: string; caption: string; sortOrder: number }[] = [];
  let transfers = 0;
  let failSecond = true;
  const portrait = Promise.withResolvers<void>();
  await page.route('**/fixture-cover/*.svg', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/missing.svg')) return route.fulfill({ status: 404 });
    if (path.endsWith('/portrait.svg')) await portrait.promise;
    const aspect = path.endsWith('/portrait.svg') ? '360 720' : '720 360';
    const [width, height] = aspect.split(' ');
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="teal"/></svg>`,
    });
  });
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ownedAlbum = albums.find((item) => path === `/v1/me/portfolios/${item.id}`);
    if (path === '/v1/uploads')
      return route.fulfill({ json: { data: { storagePath: `empty/${++transfers}.webp` } } });
    if (path === '/v1/portfolios/empty/images') {
      const photo = route.request().postDataJSON();
      if (photo.sortOrder === 1 && failSecond) {
        failSecond = false;
        return route.fulfill({ status: 503, json: {} });
      }
      uploaded.push(photo);
      return route.fulfill({ json: { data: { id: `saved-${photo.sortOrder}` } } });
    }
    const images =
      ownedAlbum?.id === 'fallback'
        ? [{ url: '/fixture-cover/missing.svg' }, { url: '/fixture-cover/landscape.svg' }]
        : ownedAlbum?.id === 'empty'
          ? uploaded.map((photo) => ({
              ...photo,
              id: `saved-${photo.sortOrder}`,
              url: '/fixture-cover/landscape.svg',
              width: 720,
              height: 360,
            }))
          : [];
    const data =
      path === '/v1/me'
        ? { id: userId, displayName: 'Photographer', roles: ['client', 'photographer'] }
        : path === '/v1/me/portfolios'
          ? albums.map((item) =>
              item.id === 'empty' && uploaded.length
                ? { ...item, coverUrl: '/fixture-cover/landscape.svg' }
                : item,
            )
          : ownedAlbum
            ? { portfolio: ownedAlbum, images }
            : [];
    return route.fulfill({ json: { data } });
  });

  await page.goto('/portfolio');
  const grid = page.locator('.media-grid');
  await expect(grid.getByRole('link', { name: 'Album còn ảnh' }).getByRole('img')).toHaveAttribute(
    'src',
    '/fixture-cover/landscape.svg',
  );
  await expect(grid.getByRole('link')).toHaveCount(5);
  const delayed = grid.getByRole('link', { name: 'Ảnh dọc' }).getByRole('img');
  await expect(delayed).toBeVisible();
  const reserved = await delayed.boundingBox();
  portrait.resolve();
  await delayed.evaluate((img: HTMLImageElement) => img.decode());
  const loaded = await delayed.boundingBox();
  expect(loaded?.width).toBe(reserved?.width);
  expect(loaded?.height).toBe(reserved?.height);
  await expect(page.getByText('Chưa có ảnh công khai')).toHaveCount(0);
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    for (const name of ['Ảnh dọc', 'Ảnh ngang', 'Album còn ảnh']) {
      const tile = grid.getByRole('link', { name, exact: true });
      await expect(tile).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      const image = tile.getByRole('img');
      await expect(image).toHaveCSS('object-fit', 'cover');
      await expect(async () => {
        const bounds = await image.boundingBox();
        expect(bounds!.width / bounds!.height).toBeCloseTo(1.5);
        expect(bounds!.width).toEqual((await tile.boundingBox())!.width);
      }).toPass();
    }
    await page.screenshot({
      path: testInfo.outputPath(`portfolio-grid-${width}.png`),
      fullPage: true,
    });
  }
  await expect(grid.getByText('Ghi chú bộ ảnh', { exact: true })).toBeVisible();
  await expect(page.getByText('Bộ ảnh cần bổ sung ảnh', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Album ảnh lỗi/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Album nháp/ })).toBeVisible();
  await grid.getByRole('link', { name: /Album nháp/ }).click();
  await expect(page).toHaveURL('/portfolios/empty?edit=1');
  await expect(page.getByRole('heading', { name: 'Album nháp', exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Hiển thị', exact: true })).toHaveCount(0);
  await page.getByLabel('Thêm ảnh', { exact: true }).setInputFiles(
    ['mot.png', 'hai.png'].map((name) => ({
      name,
      mimeType: 'image/png',
      buffer: Buffer.from(pixel, 'base64'),
    })),
  );
  const upload = page.getByRole('dialog', { name: 'Thêm ảnh' });
  await expect(upload.getByLabel('Mô tả ảnh')).toHaveCount(0);
  await upload.getByRole('button', { name: 'mot.png', exact: true }).click();
  await upload.getByLabel('Mô tả ảnh').fill('Ảnh bìa tự động');
  await upload.getByRole('button', { name: 'Tải ảnh đã chọn' }).click();
  await expect(upload.getByRole('alert')).toBeVisible();
  expect(transfers).toBe(2);
  expect(uploaded).toMatchObject([{ sortOrder: 0, caption: 'Ảnh bìa tự động' }]);
  await upload.getByRole('button', { name: 'Tải lại ảnh lỗi', exact: true }).click();
  await expect(upload).toHaveCount(0);
  expect(transfers).toBe(2);
  expect(uploaded.map(({ sortOrder }) => sortOrder)).toEqual([0, 1]);
  await expect(page.locator('.album-photo-grid img')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Xóa ảnh' })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('album-editor-mobile.png'), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: testInfo.outputPath('album-editor-desktop.png'), fullPage: true });
  await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
  await expect(grid.getByRole('link', { name: 'Album nháp' }).getByRole('img')).toBeVisible();
});

test('mobile creation keeps one draft across partial uploads and allows album and photo edits', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 });
  let creates = 0;
  let transfers = 0;
  let studioRequests = 0;
  let fail = true;
  let rejectEdit = true;
  let album = { id: 'fresh', title: '', genre: 'portrait', description: '', status: 'draft' };
  const images: { id: string; sortOrder: number; caption: string }[] = [];
  await page.route('**/v1/**', (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me')
      data = { id: userId, displayName: 'An', roles: ['client', 'photographer'] };
    if (path === '/v1/me/studios') studioRequests++;
    if (path === '/v1/portfolios' && req.method() === 'POST') {
      creates++;
      album = { ...album, ...req.postDataJSON() };
      data = album;
    }
    if (path === '/v1/uploads') data = { storagePath: 'fresh/' + ++transfers + '.webp' };
    if (path === '/v1/portfolios/fresh/images') {
      const photo = req.postDataJSON();
      if (photo.sortOrder === 1 && fail) {
        fail = false;
        return route.fulfill({ status: 503, json: {} });
      }
      const image = {
        ...photo,
        id: 'photo-' + photo.sortOrder,
        width: 1,
        height: 1,
        tags: [],
        url: 'data:image/png;base64,' + pixel,
      };
      images.push(image);
      data = image;
    }
    if (path === '/v1/me/portfolios/fresh') data = { portfolio: album, images };
    if (path === '/v1/portfolios/fresh' && req.method() === 'PATCH') {
      album = { ...album, ...req.postDataJSON() };
      data = album;
    }
    if (path === '/v1/portfolio-images/photo-0' && req.method() === 'PATCH') {
      if (rejectEdit) {
        rejectEdit = false;
        return route.fulfill({
          status: 400,
          json: {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'The request is not valid',
              details: [{ field: 'caption', reason: 'too_big' }],
            },
          },
        });
      }
      expect(req.postDataJSON()).toEqual({ caption: 'Áo dài trắng' });
      Object.assign(images[0], req.postDataJSON());
    }
    return route.fulfill({ json: { data } });
  });
  await page.goto('/portfolio/new');
  await expect(page.locator('.portfolio-picker label')).toBeInViewport();
  await page.getByLabel('Tên bộ ảnh').fill('Tháng mười hai');
  expect(studioRequests).toBe(0);
  await page.getByLabel('Thêm ảnh', { exact: true }).setInputFiles({
    name: 'first.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pixel, 'base64'),
  });
  const transfer = await page.evaluateHandle((pixel) => {
    const data = new DataTransfer();
    data.items.add(
      new File([Uint8Array.from(atob(pixel), (c) => c.charCodeAt(0))], 'retry.png', {
        type: 'image/png',
      }),
    );
    return data;
  }, pixel);
  await page.locator('.portfolio-picker').dispatchEvent('drop', { dataTransfer: transfer });
  await transfer.dispose();
  await expect(page.locator('.portfolio-upload-thumbnails button[aria-pressed]')).toHaveCount(2);
  await page.getByLabel('Thêm ảnh', { exact: true }).setInputFiles({
    name: 'remove.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pixel, 'base64'),
  });
  await page.getByRole('button', { name: 'Bỏ khỏi lựa chọn: remove.png' }).click();
  await expect(page.locator('.portfolio-upload-thumbnails button[aria-pressed]')).toHaveCount(2);
  await page.getByRole('button', { name: 'first.png', exact: true }).click();
  await page.getByLabel('Mô tả ảnh').fill('Khôi phục');
  await page.getByRole('button', { name: 'Chép mô tả sang ảnh chưa có mô tả (1)' }).click();
  await page.getByRole('button', { name: 'retry.png', exact: true }).click();
  await expect(page.getByLabel('Mô tả ảnh')).toHaveValue('Khôi phục');
  await page.getByLabel('Mô tả ảnh').fill('Riêng ảnh thứ hai');
  await expect(page.getByRole('button', { name: /Chép mô tả/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel('Tên bộ ảnh')).toHaveValue('Tháng mười hai');
  await expect(page.locator('.portfolio-upload-thumbnails button[aria-pressed]')).toHaveCount(2);
  await page.getByRole('button', { name: 'first.png', exact: true }).click();
  await expect(page.getByLabel('Mô tả ảnh')).toHaveValue('Khôi phục');
  await page.getByRole('button', { name: 'first.png', exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath('new-album-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: 'Tạo bản nháp và tải ảnh' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Tạo bản nháp và tải ảnh' })).toBeInViewport({
    ratio: 1,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole('button', { name: 'Tạo bản nháp và tải ảnh' }).click();
  await expect(page.getByRole('button', { name: 'retry.png', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.portfolio-file-error').getByRole('alert')).toBeVisible();
  await expect(page.getByText('Số ảnh đã lưu 1')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'retry.png', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.portfolio-file-error').getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Tải lại ảnh lỗi' }).click();
  await expect(page).toHaveURL('/portfolios/fresh?edit=1');
  await expect(page.locator('.album-photo-grid img')).toHaveCount(2);
  expect(creates).toBe(1);
  expect(transfers).toBe(2);
  expect(album.status).toBe('draft');
  await page.getByRole('button', { name: 'Cài đặt bộ ảnh' }).click();
  await page.getByLabel('Tên bộ ảnh').fill('Đà Lạt');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByRole('heading', { name: 'Đà Lạt' })).toBeVisible();
  await page.locator('.album-photo-grid img').first().click();
  await page.getByRole('button', { name: 'Sửa thông tin ảnh' }).click();
  const caption = page.getByLabel('Mô tả ảnh');
  await caption.fill('Áo dài trắng ');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(caption).toHaveValue('Áo dài trắng ');
  await expect(caption).toHaveAttribute('aria-invalid', 'true');
  const fieldError = page.getByRole('dialog').getByText('Rút gọn mô tả còn tối đa 300 ký tự.');
  await expect(fieldError).toBeVisible();
  await expect(page.getByText('Kiểm tra lại thông tin đã nhập')).toHaveCount(0);
  await caption.fill('Áo dài trắng');
  await expect(fieldError).toHaveCount(0);
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByRole('dialog').getByText('Áo dài trắng')).toBeVisible();
  expect(images[0].caption).toBe('Áo dài trắng');
});
