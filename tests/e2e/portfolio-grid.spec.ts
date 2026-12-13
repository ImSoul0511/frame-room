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
  await upload.getByRole('button', { name: 'mot.png' }).click();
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
  await expect(page.locator('.portfolio-upload-thumbnails button')).toHaveCount(2);
  await page.getByRole('button', { name: 'first.png' }).click();
  await page.getByLabel('Mô tả ảnh').fill('Khôi phục');
  await page.getByRole('button', { name: 'Chép mô tả sang ảnh chưa có mô tả (1)' }).click();
  await page.getByRole('button', { name: 'retry.png' }).click();
  await expect(page.getByLabel('Mô tả ảnh')).toHaveValue('Khôi phục');
  await page.getByLabel('Mô tả ảnh').fill('Riêng ảnh thứ hai');
  await expect(page.getByRole('button', { name: /Chép mô tả/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel('Tên bộ ảnh')).toHaveValue('Tháng mười hai');
  await expect(page.locator('.portfolio-upload-thumbnails button')).toHaveCount(2);
  await page.getByRole('button', { name: 'first.png' }).click();
  await expect(page.getByLabel('Mô tả ảnh')).toHaveValue('Khôi phục');
  await page.getByRole('button', { name: 'first.png' }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath('new-album-mobile.png'), fullPage: true });
  await expect(page.getByRole('button', { name: 'Tạo bản nháp và tải ảnh' })).toBeInViewport({
    ratio: 1,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole('button', { name: 'Tạo bản nháp và tải ảnh' }).click();
  await expect(page.locator('.portfolio-file-error')).toContainText('retry.png');
  await expect(page.getByText('Số ảnh đã lưu 1')).toBeVisible();
  await page.reload();
  await expect(page.locator('.portfolio-file-error')).toContainText('retry.png');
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
  await page.getByLabel('Mô tả ảnh').fill('Áo dài trắng');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByRole('dialog').getByText('Áo dài trắng')).toBeVisible();
  expect(images[0].caption).toBe('Áo dài trắng');
});
