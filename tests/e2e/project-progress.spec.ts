import { test, expect } from '@playwright/test';
import { mockSession } from './session-fixture';
import { readFileSync } from 'node:fs';

const user = '10000000-0000-4000-8000-000000000001';
const project = '10000000-0000-4000-8000-000000000002';
const booking = '10000000-0000-4000-8000-000000000003';
const photographer = '10000000-0000-4000-8000-000000000004';
const details = {
  id: project,
  ownerId: user,
  bookingId: booking,
  bookingRole: 'client',
  canAccessBooking: true,
  title: 'Chân dung',
};

test('a completed project can be archived, opened with its delivery and restored', async ({
  page,
}) => {
  await mockSession(page, user);
  let archived = false;
  let status = 'delivered';
  const writes: boolean[] = [];
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const item = { ...details, bookingStatus: status, archived, updatedAt: '2026-12-01T00:00:00Z' };
    let data: unknown = [];
    if (path === '/v1/me') data = { id: user, displayName: 'Mai', roles: ['client'] };
    if (path === '/v1/creative-projects')
      data = (url.searchParams.get('archived') === 'true') === archived ? [item] : [];
    if (path === '/v1/creative-projects/' + project) data = item;
    if (path === '/v1/creative-projects/' + project + '/archive') {
      expect(request.method()).toBe('PATCH');
      expect(request.postDataJSON()).toEqual({ archived: !archived });
      archived = !archived;
      writes.push(archived);
      data = { archived };
    }
    if (path === '/v1/bookings/' + booking + '/workspace')
      data = {
        booking: {
          id: booking,
          projectId: project,
          status,
          serviceName: details.title,
          scheduledStart: '2026-06-01T00:00:00Z',
          scheduledEnd: '2026-06-01T01:00:00Z',
          totalPrice: 500000,
        },
        project: item,
        isClient: true,
        isProvider: false,
        briefs: [],
        gallery: null,
        proofing: { quota: 2 },
        images: [],
        selections: [],
        photoFeedback: [],
        deliveries: [
          { id: 'photo', fileName: 'Frame.jpg', url: '/src/assets/genres/portrait.webp' },
        ],
        review: { rating: 5, comment: 'Đẹp' },
      };
    return route.fulfill({ json: { data } });
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const card = page.locator('.project-list-link');
  await page.goto('/projects/' + project + '?tab=settings');
  await expect(button('Xóa dự án')).toBeDisabled();
  await expect(button('Lưu trữ dự án')).toBeEnabled();
  status = 'completed';
  const capture = async (view: string) => {
    for (const [width, theme] of [
      [1280, 'light'],
      [375, 'dark'],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      if ((await page.locator('html').getAttribute('data-theme')) !== theme)
        await page.locator('.theme-switcher').click();
      await expect(view.endsWith('list') ? card : page.locator('.project-heading')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: `.artifacts/archive-after-${view}-${width}.png`,
        fullPage: true,
      });
    }
  };
  await page.goto('/projects');
  await expect(card).toContainText(details.title);
  await expect(card).toContainText('Hoàn thành');
  await expect(button('Lưu trữ dự án')).toHaveCount(0);
  await capture('list');
  await card.click();
  await expect(page.getByRole('tab', { name: 'Cài đặt dự án' })).toBeVisible();
  await expect(button('Lưu trữ dự án')).toHaveCount(0);
  await capture('details');
  await page.getByRole('tab', { name: 'Ảnh & retouch' }).click();
  await expect(page.getByText('Frame.jpg')).toBeVisible();
  await expect(button('Lưu trữ dự án')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Cài đặt dự án' }).click();
  await expect(button('Lưu trữ dự án')).toBeEnabled();
  await expect(
    page.getByRole('tabpanel').getByRole('button', { name: 'Lưu trữ dự án' }),
  ).toBeVisible();
  await capture('settings');
  await expect(button('Xóa dự án')).toHaveCount(0);
  const dialog = page.getByRole('dialog');
  for (const [width, theme] of [
    [1280, 'light'],
    [375, 'dark'],
    [320, 'light'],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    if ((await page.locator('html').getAttribute('data-theme')) !== theme)
      await page.locator('.theme-switcher').click();
    await button('Lưu trữ dự án').click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(details.title);
    await dialog.screenshot({ path: `.artifacts/project-modal-after-${width}.png` });
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const cancel = await dialog.getByRole('button', { name: 'Hủy', exact: true }).boundingBox();
    const confirm = await dialog.getByRole('button', { name: 'Lưu trữ dự án' }).boundingBox();
    expect(cancel!.x).toBeLessThan(confirm!.x);
    expect(cancel!.y).toBe(confirm!.y);
    expect(confirm!.height).toBeGreaterThanOrEqual(40);
    await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(writes).toEqual([]);
  }
  await button('Lưu trữ dự án').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Lưu trữ dự án' }).click();
  await expect(page).toHaveURL('/projects?archived=true');
  await expect(card).toContainText(details.title);
  await button('Hiện tại').click();
  await expect(page.getByText('Chưa có dự án nào.')).toBeVisible();
  await expect(card).toHaveCount(0);
  await button('Đã lưu trữ').click();
  await page.reload();
  await card.click();
  await page.getByRole('tab', { name: 'Ảnh & retouch' }).click();
  await expect(page.getByText('Frame.jpg')).toBeVisible();
  await page.getByRole('tab', { name: 'Cài đặt dự án' }).click();
  await expect(button('Khôi phục dự án')).toBeVisible();
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/projects?archived=true');
  await expect(button('Khôi phục dự án')).toHaveCount(0);
  await capture('archived-list');
  await card.click();
  await expect(button('Khôi phục dự án')).toHaveCount(0);
  await capture('archived-details');
  await page.getByRole('tab', { name: 'Cài đặt dự án' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await button('Khôi phục dự án').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Khôi phục dự án' }).click();
  await expect(page).toHaveURL('/projects');
  await expect(card).toContainText(details.title);
  await button('Đã lưu trữ').click();
  await expect(page.getByText('Chưa có dự án nào được lưu trữ.')).toBeVisible();
  expect(writes).toEqual([true, false]);
});

test('role-specific stages, sorting, portfolio consent and star ratings', async ({ page }) => {
  await mockSession(page, user);
  let rating = 0;
  let status = '';
  let provider = true;
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me')
      data = { id: user, displayName: 'Mai', roles: provider ? ['photographer'] : ['client'] };
    if (path === '/v1/me/portfolio-bookings')
      data = [
        {
          id: booking,
          serviceName: 'Chân dung',
          clientName: 'Mai',
          clientUserName: 'mai',
          clientAvatarPath: null,
          photoCount: 1,
          requests: status
            ? [
                {
                  deliveryId: 'photo',
                  status,
                  requestedAt: '2026-06-10T00:00:00Z',
                  updatedAt: '2026-06-10T00:00:00Z',
                },
              ]
            : [],
          scheduledStart: '2026-06-01T00:00:00Z',
        },
      ];
    if (path === '/v1/creative-projects')
      data = [
        { id: 'other', title: 'Ảnh Tết', updatedAt: '2026-12-03T00:00:00Z' },
        {
          ...details,
          bookingStatus: 'proofing',
          proofingStage: 'awaitingSelectionApproval',
          updatedAt: '2026-10-01T00:00:00Z',
        },
      ];
    if (path === '/v1/creative-projects/' + project)
      data = { ...details, bookingRole: provider ? 'photographer' : 'client' };
    if (path === '/v1/bookings/' + booking + '/workspace')
      data = {
        booking: {
          id: booking,
          projectId: project,
          status: 'completed',
          serviceName: 'Chân dung',
          totalPrice: 500000,
          scheduledStart: '2026-06-01T00:00:00Z',
          scheduledEnd: '2026-06-01T01:00:00Z',
        },
        project: details,
        isClient: !provider,
        isProvider: provider,
        briefs: [],
        gallery: null,
        proofing: { quota: 2 },
        images: [],
        selections: [],
        photoFeedback: [],
        portfolioSamples: {
          photographerId: provider ? photographer : undefined,
          requests: status
            ? [{ deliveryId: 'photo', displayName: 'Lan', photographerId: photographer, status }]
            : [],
        },
        deliveries: [
          {
            id: 'photo',
            fileName: 'Frame.jpg',
            mimeType: 'image/jpeg',
            url: '/src/assets/genres/portrait.webp',
          },
        ],
        review: rating ? { rating, comment: 'Đẹp' } : null,
      };
    if (path.endsWith('/deliveries/photo/portfolio')) {
      const body = route.request().postDataJSON();
      if (!provider) expect(body).toEqual({ action: 'approve', photographerId: photographer });
      else expect(body).toEqual({ action: status ? 'copy' : 'request' });
      status = provider ? (status ? 'copied' : 'pending') : 'approved';
      data = { status };
    }
    if (path.endsWith('/reviews')) rating = route.request().postDataJSON().rating;
    return route.fulfill({ json: { data } });
  });
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto('/portfolio');
  await page.getByRole('button', { name: 'Quyền sử dụng ảnh' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Tạo yêu cầu' }).click();
  await expect(dialog.getByText('Chưa gửi yêu cầu')).toBeVisible();
  await dialog.getByRole('button', { name: 'Chọn ảnh' }).click();
  const review = dialog.getByRole('button', { name: 'Xem lại yêu cầu' });
  await expect(review).toBeDisabled();
  await dialog.getByRole('checkbox', { name: 'Frame.jpg' }).check();
  await review.click();
  await expect(dialog.getByRole('img', { name: 'Ảnh' })).toBeVisible();
  await expect(dialog.getByText('Frame.jpg', { exact: true })).toBeVisible();
  expect(status).toBe('');
  await dialog.getByRole('button', { name: 'Gửi yêu cầu' }).click();
  await expect(dialog.getByText('Chờ khách hàng phản hồi', { exact: true })).toBeVisible();
  expect(status).toBe('pending');
  await dialog.getByRole('link', { name: 'Mở ảnh bàn giao' }).click();
  await expect(page).toHaveURL('/bookings/' + booking + '?tab=delivery');
  await expect(page.getByRole('button', { name: 'Xin phép dùng làm portfolio' })).toHaveCount(0);
  await expect(page.getByText('Đang chờ khách đồng ý')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sao chép vào bản nháp' })).toHaveCount(0);
  provider = false;
  await page.goto('/projects');
  const cards = page.locator('.project-list-link');
  await expect(cards.first()).toContainText('Ảnh Tết', { timeout: 20000 });
  await page.locator('.projects-toolbar .fr-selector-control').click();
  await page.getByText('Đến lượt tôi trước', { exact: true }).last().click();
  await expect(cards.first()).toContainText('Đến lượt bạn chốt danh sách ảnh');
  await expect(cards.first()).toHaveAttribute('data-action', 'true');
  await page.goto('/projects/' + project + '?tab=photos');
  await expect(page.locator('.project-heading h1')).toBeVisible();
  await expect(page.locator('.project-heading')).not.toContainText('Vai trò của bạn');
  await page.getByRole('button', { name: 'Cho phép dùng ảnh' }).click();
  await expect(page.getByText(/Đã cho phép dùng ảnh/)).toBeVisible();
  await expect(page.getByRole('spinbutton')).toHaveCount(0);
  await page.getByRole('radio', { name: '3 trên 5 sao' }).click();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: '4 trên 5 sao' })).toBeChecked();
  await page.getByLabel('Nhận xét').fill('Đẹp');
  await page.getByRole('button', { name: 'Gửi đánh giá' }).click();
  await expect.poll(() => rating).toBe(4);
  provider = true;
  await page.reload();
  await expect(page.locator('.project-heading h1')).toBeVisible();
  await expect(page.locator('.project-heading')).not.toContainText('Vai trò của bạn');
  await page.getByRole('button', { name: 'Sao chép vào bản nháp' }).click();
  await expect(page.getByText('Đã thêm vào bộ ảnh nháp')).toBeVisible();
});

for (const source of ['upload', 'Drive']) {
  test(`${source} previews use the same grouping, comparison and feedback flow`, async ({
    page,
  }, testInfo) => {
    test.skip(
      source === 'Drive' && process.env.VITE_GOOGLE_DRIVE_API_KEY !== 'test-fixture',
      'Run with the browser Drive key set to test-fixture',
    );
    const { gallerySignature, groupPhotos } =
      await import('../../apps/api/src/services/gallery-groups');
    const { encodeWebp, inspectImage } = await import('../../apps/api/src/services/media');
    await mockSession(page, user);
    const original = readFileSync('apps/web/src/assets/genres/portrait.webp');
    const files = [
      original,
      (await encodeWebp(original, 900, 88, 2_000_000)).data,
      readFileSync('apps/web/src/assets/genres/family.webp'),
    ].map((buffer, i) => ({ buffer, name: `Frame 0${i + 1}.webp`, mimeType: 'image/webp' }));
    const uploads: Buffer[] = [];
    const captions: string[] = [];
    let provider = true;
    let sent = false;
    let selection: unknown;
    let rateLimited = false;
    let groups: ReturnType<typeof groupPhotos> = [];
    await page.route('https://www.googleapis.com/drive/v3/files**', (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/files'))
        return route.fulfill({
          json: {
            files: files.map(({ name, mimeType }, i) => ({ id: String(i), name, mimeType })),
          },
        });
      return route.fulfill({
        body: files[Number(url.pathname.split('/').at(-1))].buffer,
        contentType: 'image/webp',
      });
    });
    await page.route('**/fixture-previews/*', (route) =>
      route.fulfill({
        contentType: 'image/webp',
        body: uploads[Number(route.request().url().split('/').at(-1))],
      }),
    );
    let linked = false;
    await page.route('**/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      let data: unknown = [];
      if (path === '/v1/me')
        data = { id: user, displayName: 'Lan', roles: [provider ? 'photographer' : 'client'] };
      if (path === '/v1/creative-projects/' + project)
        data = { ...details, bookingRole: provider ? 'photographer' : 'client' };
      if (path === '/v1/bookings/' + booking + '/workspace')
        data = {
          booking: {
            id: booking,
            projectId: project,
            status: sent ? 'proofing' : 'in_progress',
            scheduledStart: '2026-06-01T00:00:00Z',
            scheduledEnd: '2026-06-01T01:00:00Z',
          },
          project: details,
          isClient: !provider,
          isProvider: provider,
          briefs: [],
          gallery: {
            round: 1,
            status: sent ? 'open_for_selection' : 'draft',
            groupingStatus: 'ready',
          },
          proofing: { quota: 2, mode: 'select' },
          images: captions.map((caption, i) => ({
            id: String(i),
            caption,
            proofRound: 1,
            url: '/fixture-previews/' + i,
            provenance: 'captured',
            similarityGroupKey: groups.find((entry) => entry.id === String(i))?.key,
          })),
          selections: [],
          photoFeedback: [],
          deliveries: [],
          driveSources: [],
        };
      if (path === '/v1/uploads') {
        const req = route.request();
        expect(new URL(req.url()).searchParams.get('bucket')).toBe('gallery-previews');
        const form = await new Response(req.postDataBuffer(), {
          headers: { 'content-type': req.headers()['content-type'] },
        }).formData();
        uploads.push(Buffer.from(await (form.get('file') as File).arrayBuffer()));
        data = { storagePath: booking + '/round-1/' + captions.length + '.webp' };
      }
      if (path.endsWith('/gallery-images')) {
        const photo = route.request().postDataJSON();
        expect(photo.round).toBe(1);
        if (source === 'Drive' && captions.length === 1 && !rateLimited) {
          rateLimited = true;
          return route.fulfill({ status: 429, json: {} });
        }
        captions.push(photo.caption);
        if (captions.length === files.length) {
          groups = groupPhotos(
            await Promise.all(
              uploads.map(async (buffer, i) => {
                const { width, height } = await inspectImage(buffer);
                const thumbnail = await encodeWebp(buffer, 320, 88, 2_097_152);
                return gallerySignature(
                  { id: String(i), width, height, storagePath: String(i) },
                  thumbnail.data,
                );
              }),
            ),
          );
        }
      }
      if (path.endsWith('/transitions')) sent = route.request().postDataJSON().to === 'proofing';
      if (path.endsWith('/selections')) selection = route.request().postDataJSON();
      if (path.endsWith('/gallery-drive')) linked = true;
      return route.fulfill({ json: { data } });
    });
    await page.goto('/projects/' + project + '?tab=photos');
    if (source === 'Drive') {
      await page.getByRole('button', { name: 'Thêm thư mục Drive' }).click();
      await page
        .getByLabel('Đường dẫn thư mục Google Drive')
        .fill('https://drive.google.com/drive/folders/photos');
      await page.getByRole('button', { name: 'Nhập ảnh để nhóm và chọn' }).click();
      const retry = page.getByRole('button', { name: 'Thử tải lại' });
      await expect(retry).toBeVisible();
      expect(uploads).toHaveLength(2);
      await expect(page.getByRole('button', { name: 'Gửi ảnh xem trước' })).toBeDisabled();
      await retry.click();
    } else {
      await page.getByLabel('Tải bộ ảnh lên').setInputFiles(files);
    }
    await expect.poll(() => captions).toEqual(files.map((file) => file.name));
    expect(uploads).toHaveLength(3);
    await expect(page.locator('.proofing-gallery-grid button img[alt=""]')).toHaveCount(3);
    expect(groups.map((photo) => photo.id)).toEqual(['0', '1']);
    expect(linked).toBe(false);
    await page.getByRole('button', { name: 'Gửi ảnh xem trước' }).click();
    await expect.poll(() => sent).toBe(true);
    provider = false;
    await page.reload();
    const grid = page.locator('.proofing-gallery-select');
    await expect(grid.getByRole('img')).toHaveCount(3);
    await expect(grid.getByRole('button', { name: /So sánh ảnh/ })).toHaveCount(2);
    await grid.screenshot({ path: testInfo.outputPath('client.png') });
    await grid
      .getByRole('button', { name: /So sánh ảnh/ })
      .first()
      .click();
    await expect(page.getByRole('dialog').getByRole('img')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await grid.getByRole('button', { name: 'Chọn ảnh: Ảnh 2' }).click();
    await page.getByRole('button', { name: 'Tiếp tục đánh dấu ảnh' }).click();
    await page.getByLabel('Nhận xét chung về ảnh').fill('Tăng sáng');
    await page.getByRole('button', { name: 'Gửi ảnh và nhận xét' }).click();
    await expect
      .poll(() => selection)
      .toMatchObject({ imageIds: ['1'], feedback: [{ imageId: '1', note: 'Tăng sáng' }] });
  });
}
