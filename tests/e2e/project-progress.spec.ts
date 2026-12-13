import { test, expect } from '@playwright/test';
import { mockSession } from './session-fixture';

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

test('role-specific stages, sorting, portfolio consent and star ratings', async ({ page }) => {
  await mockSession(page, user);
  let rating = 0;
  let status = 'pending';
  let provider = false;
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me') data = { id: user, displayName: 'Mai', roles: ['client'] };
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
          requests: [
            { deliveryId: 'photo', displayName: 'Lan', photographerId: photographer, status },
          ],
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
      else expect(body).toEqual({ action: 'copy' });
      status = provider ? 'copied' : 'approved';
      data = { status };
    }
    if (path.endsWith('/reviews')) rating = route.request().postDataJSON().rating;
    return route.fulfill({ json: { data } });
  });
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto('/projects');
  const cards = page.locator('.project-list-link');
  await expect(cards.first()).toContainText('Ảnh Tết', { timeout: 20000 });
  await page.locator('.projects-toolbar .fr-selector-control').click();
  await page.getByText('Đến lượt tôi trước', { exact: true }).last().click();
  await expect(cards.first()).toContainText('Đến lượt bạn chốt danh sách ảnh');
  await expect(cards.first()).toHaveAttribute('data-action', 'true');
  await page.goto('/projects/' + project + '?tab=photos');
  await expect(page.getByText('Vai trò của bạn · Khách hàng')).toBeVisible();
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
  await expect(page.getByText('Vai trò của bạn · Nhiếp ảnh gia')).toBeVisible();
  await page.getByRole('button', { name: 'Sao chép vào bản nháp' }).click();
  await expect(page.getByText('Đã sao chép vào portfolio')).toBeVisible();
});

test('Drive import adds gallery previews with their original names instead of saving a link', async ({
  page,
}) => {
  test.skip(
    process.env.VITE_GOOGLE_DRIVE_API_KEY !== 'test-fixture',
    'Run with the browser Drive key set to test-fixture',
  );
  await mockSession(page, user);
  const captions: string[] = [];
  await page.route('https://www.googleapis.com/drive/v3/files**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/files'))
      return route.fulfill({
        json: {
          files: [
            { id: 'one', name: 'Frame 01.jpg', mimeType: 'image/jpeg' },
            { id: 'two', name: 'Frame 02.jpg', mimeType: 'image/jpeg' },
          ],
        },
      });
    return route.fulfill({ body: 'photo', contentType: 'image/jpeg' });
  });
  let linked = false;
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me') data = { id: user, displayName: 'Lan', roles: ['photographer'] };
    if (path === '/v1/creative-projects/' + project)
      data = { ...details, bookingRole: 'photographer' };
    if (path === '/v1/bookings/' + booking + '/workspace')
      data = {
        booking: {
          id: booking,
          projectId: project,
          status: 'in_progress',
          scheduledStart: '2026-06-01T00:00:00Z',
          scheduledEnd: '2026-06-01T01:00:00Z',
        },
        project: details,
        isClient: false,
        isProvider: true,
        briefs: [],
        gallery: { round: 1, status: 'draft' },
        proofing: { quota: 2, mode: 'select' },
        images: captions.map((caption, i) => ({
          id: String(i),
          caption,
          proofRound: 1,
          url: '/src/assets/genres/portrait.webp',
        })),
        selections: [],
        photoFeedback: [],
        deliveries: [],
        driveSources: [],
      };
    if (path === '/v1/uploads')
      data = { storagePath: booking + '/round-1/' + captions.length + '.webp' };
    if (path.endsWith('/gallery-images')) captions.push(route.request().postDataJSON().caption);
    if (path.endsWith('/gallery-drive')) linked = true;
    return route.fulfill({ json: { data } });
  });
  await page.goto('/projects/' + project + '?tab=photos');
  await page.getByRole('button', { name: 'Thêm thư mục Drive' }).click();
  await page
    .getByLabel('Đường dẫn thư mục Google Drive')
    .fill('https://drive.google.com/drive/folders/photos');
  await page.getByRole('button', { name: 'Nhập ảnh để nhóm và chọn' }).click();
  await expect.poll(() => captions).toEqual(['Frame 01.jpg', 'Frame 02.jpg']);
  await expect(page.locator('.booking-detail img')).toHaveCount(2);
  expect(linked).toBe(false);
});
