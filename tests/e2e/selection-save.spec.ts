import { expect, test } from '@playwright/test';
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
  await expect(viewer.locator('img')).toHaveAttribute('alt', images[1].caption);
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
  expect(submitted).toBe(true);
  expect(
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('proof:'))),
  ).toEqual([]);
});
