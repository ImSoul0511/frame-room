import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mockSession } from './session-fixture';

test('one of five photos can be viewed, saved and submitted with a ten-photo limit', async ({
  page,
}, testInfo) => {
  const user = '10000000-0000-4000-8000-000000000001';
  const project = '10000000-0000-4000-8000-000000000002';
  const booking = '10000000-0000-4000-8000-000000000003';
  await mockSession(page, user);
  await page.addInitScript(() => localStorage.setItem('frameroom.theme', 'dark'));
  await page.setViewportSize({ width: 1366, height: 690 });
  const images = ['portrait', 'family', 'portrait2', 'family', 'portrait'].map((name, i) => ({
    id: '10000000-0000-4000-8000-00000000001' + i,
    url: '/src/assets/genres/' + name + '.webp',
    caption: 'FrameRoom-photo-2026-vietnam-very-long-file-name-' + i + '.jpg',
    proofRound: 1,
    provenance: 'captured',
  }));
  let submitted = false;
  let attempts = 0;
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me') data = { id: user, displayName: 'Mai', roles: ['client'] };
    if (path === '/v1/creative-projects/' + project)
      data = {
        id: project,
        ownerId: user,
        bookingId: booking,
        canAccessBooking: true,
        title: 'Album',
      };
    if (path === '/v1/bookings/' + booking + '/workspace')
      data = {
        booking: {
          id: booking,
          projectId: project,
          status: 'proofing',
          serviceName: 'Chân dung',
          scheduledStart: '2026-07-01T02:00:00Z',
          scheduledEnd: '2026-07-01T03:00:00Z',
          totalPrice: 1000000,
        },
        project: { title: 'Album' },
        isClient: true,
        isProvider: false,
        briefs: [],
        room: null,
        gallery: { round: 1, status: submitted ? 'selection_submitted' : 'open_for_selection' },
        proofing: { mode: 'select', quota: 10, revisions: 1 },
        images,
        selections: submitted ? [{ imageId: images[1].id }] : [],
        photoFeedback: [],
        deliveries: [],
        driveSources: [],
      };
    if (path === '/v1/bookings/' + booking + '/selections') {
      expect(route.request().postDataJSON()).toMatchObject({
        imageIds: [images[1].id],
        feedback: [{ imageId: images[1].id, note: 'Sáng hơn', x: null, y: null }],
      });
      if (++attempts === 1) return route.fulfill({ status: 503, json: {} });
      submitted = true;
      data = { status: 'selection_submitted' };
    }
    return route.fulfill({ json: { data } });
  });
  const open = '/projects/' + project + '?tab=photos';
  await page.goto(open);
  const grid = page.locator('.proofing-gallery-select');
  const fullscreenErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text().includes('requestFullscreen')) {
      fullscreenErrors.push(message.text());
    }
  });
  const next = page.getByRole('button', { name: 'Tiếp tục đánh dấu ảnh' });
  await expect(grid.locator('img')).toHaveCount(5);
  await expect(next).toHaveCount(0);
  await grid.locator('.photo-expand').first().click();
  const viewer = page.locator('.photo-viewer');
  await expect(viewer).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          !document.fullscreenEnabled ||
          document.fullscreenElement?.classList.contains('photo-viewer-stage'),
      ),
    )
    .toBe(true);
  await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('img')).toHaveAttribute('alt', 'Ảnh 2');
  await expect(viewer.locator('img')).toHaveAttribute('src', images[1].url);
  await viewer.getByRole('button', { name: 'Chọn ảnh', exact: true }).click();
  await expect(viewer.getByRole('button', { name: 'Bỏ chọn' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.screenshot({ path: testInfo.outputPath('viewer.png') });
  await expect(viewer.locator('.photo-viewer-bar')).toHaveCSS('opacity', '0');
  await viewer.locator('img').hover();
  await expect(viewer.locator('.photo-viewer-bar')).toHaveCSS('opacity', '1');
  await viewer.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  expect(fullscreenErrors).toEqual([]);
  await expect(next).toBeEnabled();
  await expect(page.getByText('Đã lưu nháp trên thiết bị này')).toBeVisible();
  await grid.scrollIntoViewIfNeeded();
  await expect(next).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('grid.png') });
  await next.click();
  const note = page.locator('.proofing-note-panel textarea').first();
  await note.fill('Sáng hơn');
  await page.reload();
  await expect(note).toHaveValue('Sáng hơn');
  await page.setViewportSize({ width: 375, height: 740 });
  await note.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('note-mobile.png') });
  const send = page.getByRole('button', { name: 'Gửi ảnh và nhận xét' });
  await send.click();
  await expect.poll(() => attempts).toBe(1);
  await expect(note).toHaveValue('Sáng hơn');
  await expect(page.locator('.booking-detail [role="alert"]').first()).toBeVisible();
  await send.click();
  await expect(page.getByText('Đã gửi ảnh và nhận xét')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chốt danh sách ảnh' })).toBeInViewport();
  expect(submitted).toBe(true);
  expect(
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('proof:'))),
  ).toEqual([]);
});

for (const [mode, request, prepare] of [
  ['select', 'Yêu cầu chỉnh sửa ảnh', 'Chuẩn bị ảnh cho khách duyệt'],
  ['print', 'Yêu cầu bản in thử', 'Chuẩn bị bản in thử'],
  ['album', 'Yêu cầu chỉnh sửa ảnh', 'Chuẩn bị ảnh cho khách duyệt'],
  [undefined, 'Xin chọn lại ảnh', 'Cho khách chọn lại ảnh'],
] as const) {
  test(`revision instructions for ${mode ?? 'legacy'} bookings match the next action`, async ({
    page,
  }, testInfo) => {
    const user = '10000000-0000-4000-8000-000000000001';
    const id = '10000000-0000-4000-8000-000000000003';
    const path = '/v1/bookings/' + id;
    let isClient = true;
    let requested = false;
    let reopened = false;
    let published = false;
    let reviewed = false;
    let notes: { imageId: string; note: string }[] = [];
    let preview = false;
    let familyPreview = false;
    let replacements = 0;
    let uploads = 0;
    let interruptedReplacementId: string | undefined;
    let releasePortrait: (() => void) | undefined;
    let drivePreview = '';
    let editedPortraitUrl = '/src/assets/genres/portrait2.webp';
    await mockSession(page, user);
    await page.addInitScript(() => localStorage.setItem('frameroom.theme', 'dark'));
    await page.route('**/v1/**', async (route) => {
      const url = new URL(route.request().url()).pathname;
      let data: unknown = [];
      if (url === '/v1/me')
        data = { id: user, displayName: 'Mai', roles: [isClient ? 'client' : 'photographer'] };
      if (url === '/v1/creative-projects/album')
        data = { id: 'album', title: 'Album', bookingId: id, canAccessBooking: true };
      if (url === path + '/selections/revision-request' && isClient) requested = true;
      if (url === path + '/selections/reopen' && !isClient && requested) reopened = true;
      if (url === path + '/gallery/publish') {
        expect(isClient).toBe(false);
        expect(route.request().postDataJSON()).toEqual({ round: 2 });
        expect(published).toBe(false);
        published = true;
      }
      if (url === path + '/selections') {
        expect(published && isClient).toBe(true);
        const body = route.request().postDataJSON();
        expect(body.round).toBe(2);
        if (mode === 'select')
          expect(body.feedback).toMatchObject([{ imageId: 'edit', note: 'Tăng sáng' }]);
        else expect(body.approve).toBe(true);
        notes = body.feedback;
        reviewed = true;
      }
      if (url === '/v1/uploads') {
        uploads++;
        data = { storagePath: `${id}/round-2/edit-${uploads}.webp` };
      }
      if (url === path + '/gallery-drive') {
        drivePreview = route.request().postDataJSON().url;
        data = { url: drivePreview };
      }
      if (url === path + '/gallery-images') {
        const { originalImageId, round } = route.request().postDataJSON();
        expect(round).toBe(2);
        if (originalImageId === 'family') {
          familyPreview = true;
          return route.fulfill({ json: { data: { id: 'family-edit' } } });
        }
        expect(originalImageId).toBe('portrait');
        const submissionId = route.request().headers()['idempotency-key'];
        if (!interruptedReplacementId) {
          interruptedReplacementId = submissionId;
          await new Promise<void>((resolve) => {
            releasePortrait = resolve;
          });
          return route.fulfill({
            status: 503,
            json: {
              error: {
                code: 'SERVICE_UNAVAILABLE',
                message: 'Auth temporarily unavailable',
                details: [{ reason: 'auth_service_unavailable' }],
              },
            },
          });
        }
        if (replacements === 0) expect(submissionId).toBe(interruptedReplacementId);
        replacements++;
        preview = true;
        data = { id: 'edit' };
      }
      const gallery = {
        round: reopened ? 2 : 1,
        status:
          reviewed || !reopened
            ? 'selection_submitted'
            : published || !mode
              ? 'open_for_selection'
              : 'draft',
        approvedRound: reviewed && !notes.length ? 2 : null,
        groupingStatus: 'ready',
        revisionRequestedAt: requested && !reopened ? '2026-07-02T00:00:00Z' : null,
      };
      if (url.startsWith(path + '/selections') || url === path + '/gallery/publish') data = gallery;
      if (url === path + '/workspace')
        data = {
          booking: {
            id,
            projectId: 'album',
            serviceName: 'Album',
            status: 'proofing',
            scheduledStart: '2026-07-01T02:00:00Z',
            scheduledEnd: '2026-07-01T03:00:00Z',
            totalPrice: 1000000,
          },
          project: { title: 'Album' },
          isClient,
          isProvider: !isClient,
          gallery,
          proofing: { mode, quota: mode === 'album' ? 0 : 3, revisions: 1 },
          images: [
            {
              id: 'portrait',
              caption: 'portrait',
              url: '/src/assets/genres/portrait.webp',
              proofRound: preview && mode !== 'select' ? 2 : 1,
              provenance: 'captured',
            },
            ...(mode === 'select'
              ? [
                  {
                    id: 'unselected',
                    caption: 'unselected',
                    url: '/src/assets/genres/family.webp',
                    proofRound: 1,
                    provenance: 'captured',
                  },
                  {
                    id: 'family',
                    caption: 'family',
                    url: '/src/assets/genres/family.webp',
                    proofRound: 1,
                    provenance: 'captured',
                  },
                ]
              : []),
            ...(mode === 'select' && preview
              ? [
                  {
                    id: 'edit',
                    originalImageId: 'portrait',
                    caption: 'portrait',
                    url: editedPortraitUrl,
                    width: 564,
                    height: 1000,
                    proofRound: 2,
                    provenance: 'captured',
                  },
                ]
              : []),
            ...(familyPreview
              ? [
                  {
                    id: 'family-edit',
                    originalImageId: 'family',
                    caption: 'family',
                    url: '/src/assets/genres/family.webp',
                    proofRound: 2,
                    provenance: 'captured',
                  },
                ]
              : []),
          ],
          briefs: [],
          selections: mode === 'select' ? [{ imageId: 'portrait' }, { imageId: 'family' }] : [],
          photoFeedback: notes.map((note, i) => ({ ...note, id: String(i), round: 2 })),
          driveSources: drivePreview
            ? [{ id: 'preview', round: 2, url: drivePreview, selectedNames: [] }]
            : [],
          deliveries: [],
        };
      return route.fulfill({ json: { data } });
    });
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await page.setViewportSize({ width: 375, height: 740 });
    await page.goto('/projects/album?tab=photos');
    await button(request).press('Enter');
    await expect.poll(() => requested).toBe(true);
    await expect(page.getByText('Chờ nhiếp ảnh gia phản hồi')).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Đã gửi yêu cầu' })).toBeVisible();
    await expect(button(prepare)).toHaveCount(0);
    isClient = false;
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    await expect(page.getByText(mode ? /Ở bước tiếp theo/ : /Khách muốn đổi ảnh/)).toBeVisible();
    await button(prepare).press('Enter');
    await expect.poll(() => reopened).toBe(true);
    await expect(button('Thêm liên kết Google Drive')).toBeVisible();
    const publish = button('Xác nhận gửi ảnh và thông báo cho khách');
    if (mode) {
      await expect(page.locator('.status-proofing')).toHaveText('Đang chuẩn bị bản xem trước');
      await expect(publish).toBeDisabled();
    }
    isClient = true;
    await page.reload();
    if (!mode) {
      await expect(page.locator('.proofing-gallery-select')).toBeVisible();
      return;
    }
    await expect(page.getByText('Chờ nhiếp ảnh gia đăng bản xem trước mới.')).toBeVisible();
    await expect(button('Gửi nhận xét')).toHaveCount(0);
    if (mode === 'select') {
      isClient = false;
      await page.reload();
      await expect(page.getByLabel('Tải bộ ảnh lên')).toHaveCount(0);
      await expect(button('Thay bằng ảnh đã sửa')).toBeVisible();
      await button('Thêm liên kết Google Drive').click();
      const dialog = page.getByRole('dialog');
      await dialog
        .getByLabel('Liên kết tệp hoặc thư mục Google Drive')
        .fill('https://drive.google.com/file/d/revision/view');
      await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click();
      await expect(page.getByRole('link', { name: 'Mở trong Google Drive' })).toBeVisible();
      const cards = page.locator('.proofing-gallery-grid figure:visible');
      const strip = page.locator('.proofing-filmstrip');
      await expect(cards).toHaveCount(1);
      await expect(cards).toContainText('Ảnh 1');
      await expect(strip.getByRole('button', { name: 'Ảnh 3' })).toBeVisible();
      for (const version of [1, 2]) {
        await cards
          .first()
          .getByLabel('Thay bằng ảnh đã sửa')
          .setInputFiles({
            name: 'edit.jpg',
            mimeType: 'image/jpeg',
            buffer: Buffer.from('fixture' + version),
          });
        if (version === 1) {
          await expect.poll(() => Boolean(releasePortrait)).toBe(true);
          const portraitPicker = cards.first().getByLabel('Thay bằng ảnh đã sửa');
          const familyPicker = cards.last().getByLabel('Thay bằng ảnh đã sửa');
          await expect(portraitPicker).toBeDisabled();
          await expect(publish).toBeDisabled();
          await expect(cards.first().locator('div[role="status"]')).toHaveText(
            'Đang tải và lưu ảnh…',
          );
          await strip.getByRole('button', { name: 'Ảnh 3' }).click();
          await expect(cards).toContainText('Ảnh 3');
          await expect(familyPicker).toHaveCount(0);
          await strip.getByRole('button', { name: 'Ảnh 2' }).click();
          await expect(cards).toContainText('Ảnh 2');
          await expect(familyPicker).toBeEnabled();
          await familyPicker.setInputFiles({
            name: 'family-edit.jpg',
            mimeType: 'image/jpeg',
            buffer: Buffer.from('family edit fixture'),
          });
          await expect(cards.last()).toContainText('Bản đã sửa');
          await expect(familyPicker).toBeEnabled();
          await strip.getByRole('button', { name: 'Ảnh 1' }).click();
          await expect(portraitPicker).toBeDisabled();
          releasePortrait?.();
          await expect(cards.first().getByRole('alert')).toContainText(
            'Dịch vụ đăng nhập đang gián đoạn',
          );
          await expect(publish).toBeDisabled();
          let profileUnavailable = false;
          await page.route(
            '**/v1/me',
            async (route) => {
              await route.fulfill({ status: 503, json: {} });
              profileUnavailable = true;
            },
            { times: 1 },
          );
          await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
          await expect.poll(() => profileUnavailable).toBe(true);
          await cards.first().getByRole('button', { name: 'Thử tải lại' }).click();
        }
        await expect.poll(() => replacements).toBe(version);
        expect(uploads).toBe(version + 1);
        await expect(cards.first().getByLabel('Thay bằng ảnh đã sửa')).toBeEnabled();
        await expect(cards.first()).toContainText('Bản đã sửa');
        await expect(cards.first().locator('div[role="status"]')).toHaveText('Đã lưu ảnh thay thế');
        await expect(cards.first()).not.toContainText('Ảnh chỉnh sửa bằng AI');
        await expect(cards).toHaveCount(1);
      }
      await page.reload();
      await expect(cards.first().locator('div[role="status"]')).toHaveText('Đã lưu ảnh thay thế');
      const photo = cards.first().locator('.fitted-image img');
      await expect
        .poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBe(564);
      const frame = cards.first().locator('.fitted-image');
      const size = () => frame.evaluate((node) => [node.clientWidth, node.clientHeight]);
      const originalSize = await size();
      let finishImage: (() => void) | undefined;
      await page.route(
        /\/portrait2\.webp\?signature=refreshed$/,
        async (route) => {
          await new Promise<void>((resolve) => {
            finishImage = resolve;
          });
          await route.continue();
        },
        { times: 1 },
      );
      editedPortraitUrl += '?signature=refreshed';
      try {
        await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
        await expect(photo).toHaveAttribute('src', editedPortraitUrl);
        await expect.poll(() => Boolean(finishImage)).toBe(true);
        expect(await size()).toEqual(originalSize);
      } finally {
        finishImage?.();
      }
      for (const width of [681, 375]) {
        await page.setViewportSize({ width, height: 740 });
        const layout = await cards.first().evaluate((card) => {
          const stage = card.querySelector('.proofing-frame')!.getBoundingClientRect();
          const image = card.querySelector('.fitted-image img')!.getBoundingClientRect();
          const footer = card
            .querySelector('.proofing-replacement-controls')!
            .getBoundingClientRect();
          return {
            centerOffset: Math.abs((stage.left + stage.right - image.left - image.right) / 2),
            ratio: image.width / image.height,
            excessWidth: stage.width - image.width,
            footerGap: footer.top - stage.bottom,
            footerOverflow: Math.max(
              footer.right - card.getBoundingClientRect().right,
              card.getBoundingClientRect().left - footer.left,
            ),
          };
        });
        expect(layout.centerOffset).toBeLessThan(1);
        expect(Math.abs(layout.excessWidth)).toBeLessThan(1);
        expect(layout.ratio).toBeCloseTo(564 / 1000, 2);
        expect(layout.footerGap).toBeGreaterThanOrEqual(8);
        expect(layout.footerOverflow).toBeLessThan(1);
        await cards.first().screenshot({ path: testInfo.outputPath(`retouch-${width}.png`) });
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      await expect(button('Sửa nhóm ảnh')).toHaveCount(0);
    } else {
      isClient = false;
      preview = true;
      await page.reload();
    }
    expect(published).toBe(false);
    await publish.click();
    await expect(page.getByText('Đã gửi ảnh cho khách duyệt.')).toBeVisible();
    await expect(page.getByLabel('Thay bằng ảnh đã sửa')).toHaveCount(0);
    isClient = true;
    await page.reload();
    await expect(page.locator('.status-proofing')).toHaveText('Xem và góp ý về ảnh');
    await expect(page.getByRole('heading', { name: 'Ảnh xem trước' })).toBeVisible();
    await expect(button('Ghi chú trên ảnh')).toBeVisible();
    await expect(button('Gửi nhận xét')).toHaveCount(0);
    await expect(button('Duyệt bản cuối')).toBeEnabled();
    if (mode === 'select') {
      await expect(page.getByRole('link', { name: 'Mở trong Google Drive' })).toHaveAttribute(
        'href',
        'https://drive.google.com/file/d/revision/view',
      );
      await expect(page.locator('.proofing-gallery-grid img[alt="Ảnh"]')).toHaveAttribute(
        'src',
        /portrait2/,
      );
      await expect(page.getByText('unselected')).toHaveCount(0);
    }
    await expect(page.locator('.proofing-gallery-select')).toHaveCount(0);
    if (mode === 'select') {
      await page.getByLabel('Nhận xét chung về ảnh').fill('Tăng sáng');
      await button('Gửi nhận xét').click();
      await expect(page.locator('.status-proofing')).toHaveText('Đến lượt bạn duyệt bản cuối');
      await expect(
        page
          .locator('li')
          .filter({ has: page.getByText('Tăng sáng', { exact: true }) })
          .last(),
      ).toContainText('Vòng 2');
      isClient = false;
      await page.reload();
      await expect(page.locator('.status-proofing')).toHaveText('Chờ khách duyệt bản cuối');
      await expect(
        page
          .locator('li')
          .filter({ has: page.getByText('Tăng sáng', { exact: true }) })
          .last(),
      ).toContainText('Vòng 2');
    } else {
      await button('Duyệt bản cuối').click();
      await expect(page.getByText('Đã duyệt bản cuối.')).toBeVisible();
    }
  });
}

for (const viaDrive of [false, true]) {
  test(`a provider can prepare a submitted selection, then deliver via ${viaDrive ? 'Drive' : 'file'} after client confirmation`, async ({
    page: client,
    browser,
  }, testInfo) => {
    const provider = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await client.setViewportSize({ width: 375, height: 740 });
    const id = '10000000-0000-4000-8000-000000000003';
    const path = '/v1/bookings/' + id;
    const photos = '/projects/album?tab=photos';
    let approved = false;
    let uploaded = false;
    let delivered = false;
    let completed = false;
    let archived = false;
    const shareUrl = 'https://drive.google.com/file/d/final-cut/view?usp=sharing';
    const file = viaDrive
      ? { id: 'file', fileName: 'Video', driveUrl: shareUrl, url: shareUrl }
      : { id: 'file', originalImageId: 'family', fileName: 'final.jpg', url: '/signed/final.jpg' };
    for (const page of [client, provider]) {
      const isClient = page === client;
      const user = isClient
        ? '10000000-0000-4000-8000-000000000001'
        : '10000000-0000-4000-8000-000000000002';
      await mockSession(page, user);
      await page.route('**/v1/**', (route) => {
        const url = new URL(route.request().url()).pathname;
        const booking = {
          id,
          projectId: 'album',
          serviceName: 'Gói test',
          version: completed ? 5 : delivered ? 4 : 3,
          status: completed ? 'completed' : delivered ? 'delivered' : 'proofing',
          scheduledStart: '2026-07-01T02:00:00Z',
          scheduledEnd: '2026-07-01T03:00:00Z',
          totalPrice: 1000000,
        };
        let data: unknown = [];
        if (url === '/v1/me')
          data = { id: user, displayName: 'Mai', roles: [isClient ? 'client' : 'photographer'] };
        if (url === '/v1/creative-projects/album')
          data = {
            id: 'album',
            title: 'Album',
            bookingId: id,
            canAccessBooking: true,
            bookingStatus: booking.status,
            canManageProject: isClient,
            archived,
          };
        if (url === '/v1/creative-projects/album/archive' && isClient) {
          expect(completed).toBe(true);
          expect(route.request().postDataJSON()).toEqual({ archived: true });
          archived = true;
          data = { archived };
        }
        if (url === path + '/workspace')
          data = {
            booking,
            project: { title: 'Album' },
            isClient,
            isProvider: !isClient,
            briefs: [],
            gallery: {
              round: 1,
              status: 'selection_submitted',
              approvedRound: approved ? 1 : null,
            },
            proofing: { mode: 'select', quota: 3, revisions: 1 },
            images: ['portrait', 'family'].map((name) => ({
              id: name,
              caption: name,
              url: '/src/assets/genres/' + name + '.webp',
              provenance: 'captured',
            })),
            selections: [{ imageId: 'family' }],
            photoFeedback: [],
            driveSources: [],
            deliveries: uploaded && (!isClient || delivered) ? [file] : [],
          };
        if (url === path + '/selections/approve' && isClient) {
          approved = true;
          data = { approvedRound: 1 };
        }
        if (url === path + '/delivery-upload' && !isClient)
          data = { storagePath: id + '/final.jpg', mimeType: 'image/jpeg', token: 'fixture' };
        if (url === path + '/deliveries' && !isClient) {
          expect(route.request().postDataJSON()).toMatchObject({
            originalImageId: 'family',
            round: 1,
          });
          uploaded = true;
          data = file;
        }
        if (url === path + '/delivery-drive' && !isClient) {
          expect(route.request().postDataJSON()).toMatchObject({
            url: shareUrl,
            round: 1,
            label: 'Video',
          });
          uploaded = true;
          data = file;
        }
        if (url === path + '/transitions' && !isClient) {
          expect(approved && uploaded).toBe(true);
          expect(route.request().postDataJSON().to).toBe('delivered');
          delivered = true;
          data = { ...booking, status: 'delivered', version: 4 };
        }
        if (url === path + '/transitions' && isClient) {
          expect(delivered && !completed).toBe(true);
          expect(route.request().postDataJSON()).toMatchObject({ to: 'completed', version: 4 });
          completed = true;
          data = { ...booking, status: 'completed', version: 5 };
        }
        return route.fulfill({ json: { data } });
      });
    }
    await provider.route('**/storage/v1/**', (route) =>
      route.fulfill({ json: { Key: 'final.jpg' } }),
    );
    await provider.goto('/bookings/' + id);
    await expect(provider.locator('.booking-summary .status')).toContainText(
      'Chờ khách chốt danh sách ảnh',
    );
    await provider.getByRole('link', { name: 'Ảnh & retouch' }).click();
    await expect(provider.getByLabel('Chỉ hiện ảnh đã chọn')).toHaveCount(0);
    await expect(provider.locator('.proofing-gallery-grid figure')).toHaveCount(1);
    await expect(provider.locator('.proofing-gallery-grid figure img[alt="Ảnh"]')).toHaveAttribute(
      'src',
      '/src/assets/genres/family.webp',
    );
    await provider.getByRole('tab', { name: 'Bàn giao' }).click();
    if (viaDrive) {
      await provider.getByRole('button', { name: 'Thêm liên kết Google Drive' }).click();
      const dialog = provider.getByRole('dialog');
      const field = dialog.getByLabel('Liên kết tệp hoặc thư mục Google Drive');
      await field.fill('https://drive.google.com.example.com/file/d/invalid/view');
      await expect(dialog.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
      await field.fill(shareUrl);
      await dialog.getByLabel('Tên liên kết').fill('Video');
      await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click();
      await expect(provider.getByRole('link', { name: /Mở trong Google Drive/ })).toHaveAttribute(
        'href',
        shareUrl,
      );
    } else
      await provider.getByLabel('Chọn tệp hoàn thiện').setInputFiles({
        name: file.fileName,
        mimeType: 'image/jpeg',
        buffer: Buffer.from('fixture'),
      });
    await expect.poll(() => uploaded).toBe(true);
    const deliver = provider.getByRole('button', { name: 'Bàn giao ảnh', exact: true });
    await expect(deliver).toHaveCount(0);
    await client.goto(photos);
    await expect(client.getByRole('button', { name: 'Chốt danh sách ảnh' })).toBeInViewport({
      ratio: 1,
    });
    await expect(client.locator('.booking-detail')).not.toContainText(file.fileName);
    await client.screenshot({ path: testInfo.outputPath('confirmation.png') });
    await client.getByRole('button', { name: 'Chốt danh sách ảnh' }).click();
    await expect.poll(() => approved).toBe(true);
    await expect(client.getByText('Đang chuẩn bị bàn giao')).toBeVisible();
    await provider.goto(photos);
    await expect(deliver).toBeInViewport({ ratio: 1 });
    await provider.screenshot({ path: testInfo.outputPath('delivery.png') });
    await deliver.click();
    await expect.poll(() => delivered).toBe(true);
    await client.reload();
    await expect(
      client.getByRole('link', { name: viaDrive ? /Mở trong Google Drive/ : /final.jpg/ }),
    ).toHaveAttribute('href', file.url);
    await expect(client.getByRole('button', { name: 'Xác nhận hoàn thành' })).toBeVisible();
    await expect(client.locator('.proofing-gallery-grid')).toHaveCount(0);
    if (!viaDrive) {
      await client.evaluate(() =>
        Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }),
      );
      const bytes = Buffer.from([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
      await client.route('**/signed/final.jpg', (route) =>
        route.fulfill({ body: bytes, contentType: 'image/jpeg' }),
      );
      const download = client.waitForEvent('download');
      await client.getByRole('button', { name: /Tải các tệp dưới dạng ZIP/ }).click();
      const archive = await download;
      expect(archive.suggestedFilename()).toBe('FrameRoom.zip');
      const contents = await readFile(await archive.path());
      expect(contents.readUInt32LE(0)).toBe(0x04034b50);
      expect(contents.includes('final.jpg')).toBe(true);
      expect(contents.includes(bytes)).toBe(true);
    }
    await client.getByRole('button', { name: 'Xác nhận hoàn thành' }).click();
    await expect.poll(() => completed).toBe(true);
    await expect(client.getByRole('heading', { name: 'Đánh giá trải nghiệm' })).toBeVisible();
    await client.reload();
    await expect(client.getByRole('button', { name: 'Xác nhận hoàn thành' })).toHaveCount(0);
    await expect(client.getByRole('tab', { name: 'Ảnh & retouch' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(client.getByRole('button', { name: 'Lưu trữ dự án', exact: true })).toHaveCount(0);
    await client.getByRole('tab', { name: 'Cài đặt dự án' }).click();
    await client.getByRole('button', { name: 'Lưu trữ dự án', exact: true }).click();
    await client
      .getByRole('dialog')
      .getByRole('button', { name: 'Lưu trữ dự án', exact: true })
      .click();
    await expect.poll(() => archived).toBe(true);
    await provider.close();
  });
}

for (const isClient of [true, false]) {
  test(`delivered booking shows the completion step for the ${isClient ? 'client' : 'provider'}`, async ({
    page,
  }) => {
    const user = isClient
      ? '10000000-0000-4000-8000-000000000001'
      : '10000000-0000-4000-8000-000000000002';
    const id = '10000000-0000-4000-8000-000000000003';
    const path = '/v1/bookings/' + id;
    const due = new Date(Date.now() + 168 * 3600000).toISOString();
    let completed = false;
    await mockSession(page, user);
    await page.route('**/v1/**', (route) => {
      const url = new URL(route.request().url()).pathname;
      let data: unknown = [];
      if (url === '/v1/me')
        data = { id: user, displayName: 'Mai', roles: [isClient ? 'client' : 'photographer'] };
      if (url === path + '/transitions') {
        expect(isClient && !completed).toBe(true);
        expect(route.request().postDataJSON()).toMatchObject({ to: 'completed', version: 4 });
        completed = true;
        data = { id, status: 'completed', version: 5 };
      }
      if (url === path + '/workspace')
        data = {
          booking: {
            id,
            projectId: 'album',
            serviceName: 'Chụp chân dung',
            version: completed ? 5 : 4,
            status: completed ? 'completed' : 'delivered',
            completionDueAt: completed ? null : due,
            scheduledStart: '2026-12-18T16:34:00Z',
            scheduledEnd: '2026-12-18T16:49:00Z',
            totalPrice: 1500000,
          },
          project: { title: 'Chân dung cuối năm' },
          isClient,
          isProvider: !isClient,
          briefs: [],
          gallery: { round: 1, status: 'selection_submitted', approvedRound: 1 },
          proofing: { mode: 'select', quota: 3, revisions: 1 },
          images: [],
          selections: [],
          driveSources: [],
          photographers: [{ displayName: 'Nguyễn Minh Anh' }],
          deliveries: [{ id: 'file', fileName: 'Chân dung.jpg', url: '/signed/final.jpg' }],
        };
      return route.fulfill({ json: { data } });
    });
    await page.goto('/bookings/' + id);
    await page
      .getByRole('link', { name: isClient ? 'Xem ảnh để hoàn tất' : 'Xem ảnh đã giao' })
      .click();
    await expect(page).toHaveURL('/bookings/' + id + '?tab=delivery');
    const confirm = page.getByRole('button', { name: 'Xác nhận hoàn thành' });
    await expect(page.getByRole('link', { name: /Chân dung.jpg/ })).toBeVisible();
    await expect(confirm).toHaveCount(isClient ? 1 : 0);
    const completion = page.locator('.booking-completion');
    await expect(completion.locator('time')).toHaveAttribute('datetime', due);
    if (isClient)
      await expect(completion.getByRole('button', { name: 'Xác nhận hoàn thành' })).toBeEnabled();
    else
      await expect(completion.getByRole('button', { name: 'Xác nhận hoàn thành' })).toHaveCount(0);
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ['light', 'dark']) {
        if ((await page.locator('html').getAttribute('data-theme')) !== theme)
          await page.locator('.theme-switcher').click();
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        );
        expect(
          await page
            .locator('.booking-detail > .tabs')
            .evaluate((el) => el.scrollWidth <= el.clientWidth),
        ).toBe(true);
        await page.screenshot({
          path: `.artifacts/finish-after-${isClient ? 'client' : 'provider'}-${width}-${theme}.png`,
          fullPage: true,
        });
      }
    }
    if (isClient) {
      await confirm.click();
      await expect.poll(() => completed).toBe(true);
      await expect(completion).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole('link', { name: /Chân dung.jpg/ })).toBeVisible();
      await expect(confirm).toHaveCount(0);
    }
  });
}

test('client skips retouching and provider uploads a ZIP and individual photos in one batch', async ({
  page: client,
  browser,
}) => {
  const provider = await browser.newPage();
  const id = '10000000-0000-4000-8000-000000000003';
  const path = '/v1/bookings/' + id;
  const files: string[] = [];
  let skipped = false;
  for (const page of [client, provider]) {
    const isClient = page === client;
    const user = isClient
      ? '10000000-0000-4000-8000-000000000001'
      : '10000000-0000-4000-8000-000000000002';
    await mockSession(page, user);
    await page.route('**/storage/v1/**', (r) => r.fulfill({ json: { Key: 'test' } }));
    await page.route('**/v1/**', (r) => {
      const url = new URL(r.request().url()).pathname;
      let data: unknown = [];
      if (url === '/v1/me')
        data = { id: user, displayName: 'Mai', roles: [isClient ? 'client' : 'photographer'] };
      if (url === path + '/workspace')
        data = {
          booking: {
            id,
            projectId: 'album',
            status: 'proofing',
            version: 3,
            serviceName: 'Chân dung',
            scheduledStart: '2026-07-01T02:00:00Z',
            scheduledEnd: '2026-07-01T03:00:00Z',
            totalPrice: 1000000,
          },
          project: { title: 'Album' },
          isClient,
          isProvider: !isClient,
          briefs: [],
          room: null,
          gallery: {
            round: 1,
            status: skipped ? 'selection_submitted' : 'open_for_selection',
            approvedRound: skipped ? 1 : null,
            skippedRetouch: skipped,
          },
          proofing: { mode: 'select', quota: 5, revisions: 1 },
          images: [
            {
              id: 'portrait',
              caption: 'Mai',
              url: '/src/assets/genres/portrait.webp',
              proofRound: 1,
              provenance: 'captured',
            },
          ],
          selections: [],
          photoFeedback: [],
          deliveries: [],
          driveSources: [],
        };
      if (url === path + '/selections') {
        expect(r.request().postDataJSON()).toEqual({ imageIds: [], round: 1, skipRetouch: true });
        skipped = true;
        data = { status: 'selection_submitted', approvedRound: 1 };
      }
      if (url === path + '/delivery-upload') {
        const { fileName } = r.request().postDataJSON();
        data = {
          storagePath: id + '/' + fileName,
          mimeType: fileName.endsWith('zip') ? 'application/zip' : 'image/jpeg',
          token: 'fixture',
        };
      }
      if (url === path + '/deliveries') {
        const item = r.request().postDataJSON();
        expect(item.round).toBe(1);
        files.push(item.fileName);
        data = { ...item, id: item.fileName };
      }
      return r.fulfill({ json: { data } });
    });
  }
  await client.goto('/bookings/' + id + '?tab=gallery');
  const track = client.locator('.booking-progress [aria-current="step"]');
  await expect(track).toContainText('Chọn ảnh');
  const skip = client.getByRole('button', { name: 'Bỏ qua retouch' });
  await skip.click();
  await client.getByRole('dialog').getByText('Hủy').click();
  expect(skipped).toBe(false);
  await skip.click();
  await client.getByText('Xác nhận giữ nguyên ảnh').click();
  await expect(track).toContainText('Bàn giao');
  await expect.poll(() => skipped).toBe(true);
  await provider.goto('/bookings/' + id + '?tab=delivery');
  const input = provider.getByLabel('Thêm ảnh hoặc tệp ZIP');
  await expect(input).toHaveAttribute('accept', /image\/jpeg.*\.zip/);
  await input.setInputFiles(
    ['album.zip', 'mai.jpg', 'mai-2.jpg'].map((name) => ({
      name,
      mimeType: name.endsWith('zip') ? 'application/zip' : 'image/jpeg',
      buffer: Buffer.from('fixture'),
    })),
  );
  await expect.poll(() => files).toEqual(['album.zip', 'mai.jpg', 'mai-2.jpg']);
  await provider.close();
});
