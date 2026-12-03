import { expect, test } from '@playwright/test';

test('portfolio covers recover and a batch upload retries only the failed attachment', async ({
  page,
}, testInfo) => {
  const authUrl = process.env.VITE_SUPABASE_URL;
  test.skip(!authUrl, 'Requires configured Auth client. Album requests use fixtures.');
  const authOrigin = new URL(authUrl!).origin;
  const userId = '11111111-1111-4111-8111-111111111111';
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
  await page.route('**/fixture-cover/*.svg', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/missing.svg')) return route.fulfill({ status: 404 });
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
  await expect(grid.getByRole('link')).toHaveCount(3);
  await expect(page.getByText('Chưa có ảnh công khai')).toHaveCount(0);
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [name, ratio] of [
      ['Ảnh dọc', 0.5],
      ['Ảnh ngang', 2],
    ] as const) {
      const tile = grid.getByRole('link', { name, exact: true });
      await expect(tile).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      const image = tile.getByRole('img');
      await expect(image).toHaveCSS('object-fit', 'contain');
      await expect(async () => {
        const bounds = await image.boundingBox();
        expect(bounds!.width / bounds!.height).toBeCloseTo(ratio);
      }).toPass();
    }
    await page.screenshot({
      path: testInfo.outputPath(`portfolio-grid-${width}.png`),
      fullPage: true,
    });
  }
  await expect(grid.getByText('Ghi chú bộ ảnh', { exact: true })).toBeVisible();
  await expect(page.getByText('Bộ ảnh cần bổ sung ảnh', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Album ảnh lỗi' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Album nháp' })).toHaveCount(0);
  await page.goto('/portfolios/empty?edit=1');
  await expect(page).toHaveURL('/portfolios/empty?edit=1');
  await expect(page.getByRole('heading', { name: 'Album nháp', exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Hiển thị', exact: true })).toHaveCount(0);
  await page.getByLabel('Thêm ảnh', { exact: true }).setInputFiles(
    ['mot.png', 'hai.png'].map((name) => ({
      name,
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=',
        'base64',
      ),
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
