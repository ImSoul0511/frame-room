import { expect, test, type Page } from '@playwright/test';
import { mockSession } from './session-fixture';

const userId = '11111111-1111-4111-8111-111111111111';
const id = '22222222-2222-4222-8222-222222222222';
const createdAt = '2026-12-13T05:00:00Z';

async function prepare(page: Page, roles: string[]) {
  await mockSession(page, userId);
  const report = { id, reason: 'spam', status: 'open', createdAt, description: 'Bài đăng lặp lại' };
  const data: Record<string, unknown> = {
    '/v1/me': { id: userId, displayName: 'Minh', userName: 'minh', roles },
    '/v1/admin/reports': [report],
    [`/v1/admin/reports/${id}`]: { report, target: { title: 'Bộ ảnh mùa thu' }, history: [] },
    '/v1/admin/review-reassessments': [
      { id, rating: 4, comment: 'Đã chỉnh sửa', reassessmentRequestedAt: createdAt, history: [] },
    ],
    '/v1/admin/booking-completions': {
      items: [{ id, serviceName: 'Ảnh chân dung', completionDueAt: createdAt }],
      hasNext: false,
    },
  };
  const requests: string[] = [];
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/v1/admin/')) requests.push(request.method());
    return route.fulfill({ json: { data: data[path] ?? [] } });
  });
  await page.goto('/admin');
  return requests;
}

for (const role of ['admin_viewer', 'system_admin']) {
  test(`admin controls for ${role}`, async ({ page }) => {
    const viewer = role === 'admin_viewer';
    if (viewer) await page.setViewportSize({ width: 375, height: 812 });
    const requests = await prepare(page, ['client', role]);
    await expect(page.getByText(viewer ? 'Chỉ xem' : 'Toàn quyền', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Nội dung rác/ }).click();
    await expect(page.getByText('Bài đăng lặp lại')).toBeVisible();
    await expect(page.getByText('Đã chỉnh sửa')).toBeVisible();
    await expect(page.getByLabel('Lý do quyết định')).toHaveCount(viewer ? 0 : 2);
    for (const name of ['Ẩn nội dung báo cáo', 'Duyệt hiển thị']) {
      await expect(page.getByRole('button', { name })).toHaveCount(viewer ? 0 : 1);
    }
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    await page.getByRole('link', { name: 'Hoàn tất lịch chụp' }).click();
    await expect(page.getByRole('heading', { name: 'Ảnh chân dung' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tạm giữ do tranh chấp' })).toHaveCount(
      viewer ? 0 : 1,
    );
    expect(requests.every((method) => method === 'GET')).toBe(true);
  });
}

test('regular accounts cannot open the admin workspace', async ({ page }) => {
  const requests = await prepare(page, ['client']);
  await expect(page.getByText('Bạn không có quyền thực hiện thao tác này.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Quản trị' })).toHaveCount(0);
  expect(requests).toEqual([]);
});
