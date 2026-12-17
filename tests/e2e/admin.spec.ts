import { expect, test, type Page } from '@playwright/test';
import { mockSession } from './session-fixture';

const userId = '11111111-1111-4111-8111-111111111111';
const id = '22222222-2222-4222-8222-222222222222';
const createdAt = '2026-12-13T05:00:00Z';

async function prepare(page: Page, roles: string[], destination = '/admin') {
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
  await page.goto(destination);
  return requests;
}

test('password sign-in ignores legacy signup metadata and customer return paths', async ({
  page,
}) => {
  const projectUrl = process.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
  test.skip(!projectUrl, 'Requires public Auth configuration for the isolated login fixture.');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => localStorage.setItem('frameroom.theme', 'dark'));
  const user = {
    id: userId,
    email: 'viewer@example.test',
    aud: 'authenticated',
    role: 'authenticated',
    user_metadata: { registration_role: 'photographer' },
    app_metadata: { provider: 'email' },
    created_at: createdAt,
    email_confirmed_at: createdAt,
  };
  const calls: string[] = [];
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    calls.push(path);
    const data =
      path === '/v1/me'
        ? { id: userId, displayName: 'Viewer', userName: 'viewer', roles: ['admin_viewer'] }
        : [];
    return route.fulfill({ json: { data } });
  });
  let signedIn = false;
  await page.route(projectUrl + '/**', (route) => {
    if (!route.request().url().includes('/auth/v1/token?grant_type=password'))
      return route.fulfill({ json: user });
    signedIn = true;
    return route.fulfill({
      json: {
        access_token: 'isolated-access-token',
        refresh_token: 'isolated-refresh-token',
        token_type: 'bearer',
        expires_in: 3600,
        user,
      },
    });
  });
  await page.goto('/auth?next=%2Fbookings');
  await page.locator('input[type="email"]').fill(user.email);
  const password = page.locator('input[type="password"]');
  await password.fill('FixtureOnly123');
  await password.press('Enter');
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.locator('.admin-role')).toHaveText('View only');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(signedIn).toBe(true);
  expect(calls.every((path) => path === '/v1/me' || path.startsWith('/v1/admin/'))).toBe(true);
});

test('dedicated admin session overrides customer return paths and refreshes in isolation', async ({
  page,
}) => {
  await prepare(page, ['system_admin'], '/auth?next=%2Fprojects');
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.locator('.admin-workspace')).toBeVisible();
  await page.goto('/studio');
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/onboarding');
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/admin/booking-completions');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ảnh chân dung' })).toBeVisible();
  await expect(
    page.locator('.app-layout, .photographer-account-sidebar, .primary-navigation, .site-header'),
  ).toHaveCount(0);
});

for (const role of ['admin_viewer', 'system_admin']) {
  test(`admin controls for ${role}`, async ({ page }) => {
    const viewer = role === 'admin_viewer';
    if (viewer) await page.setViewportSize({ width: 375, height: 812 });
    const requests = await prepare(page, ['client', role]);
    await expect(page.getByText(viewer ? 'Chỉ xem' : 'Toàn quyền', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Phân quyền' })).toHaveCount(viewer ? 0 : 1);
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

test('view-only access cannot open the account management URL', async ({ page }) => {
  await prepare(page, ['client', 'admin_viewer']);
  let accessed = false;
  await page.route('**/v1/admin/accounts', (route) => {
    accessed = true;
    return route.abort();
  });
  await page.goto('/admin/accounts');
  await expect(page.getByRole('alert')).toContainText('Bạn không có quyền');
  expect(accessed).toBe(false);
});

test('an administrator can grant, edit and revoke access without editing their own role', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await prepare(page, ['client', 'system_admin']);
  const self = { id: userId, displayName: 'Minh', userName: 'minh', role: 'system_admin' };
  const candidate = { id, displayName: 'Hà', userName: 'hanguyen', role: null };
  let role: string | null = null;
  const changes: unknown[] = [];
  await page.route('**/v1/admin/accounts', (route) =>
    route.fulfill({ json: { data: role ? [self, { ...candidate, role }] : [self] } }),
  );
  await page.route('**/v1/admin/account-candidates', (route) =>
    route.fulfill({ json: { data: [candidate] } }),
  );
  await page.route(`**/v1/admin/accounts/${id}`, (route) => {
    const input = route.request().postDataJSON();
    changes.push(input);
    role = input.role;
    return route.fulfill({ json: { data: { ...candidate, role } } });
  });
  await page.getByRole('link', { name: 'Phân quyền' }).click();
  const list = page.locator('.admin-accounts');
  await expect(list).toContainText('@minh');
  await expect(list.getByRole('button', { name: 'Đổi quyền' })).toHaveCount(0);
  await list.getByRole('combobox').fill('hanguyen');
  await page.getByRole('option', { name: /hanguyen/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio', { name: 'Chỉ xem' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Thêm quản trị viên' }).click();
  const account = list.locator('.list-row').filter({ hasText: '@hanguyen' });
  await expect(account).toContainText('Chỉ xem');
  await account.getByRole('button', { name: 'Đổi quyền' }).click();
  await dialog.getByRole('radio', { name: 'Toàn quyền' }).check();
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(account).toContainText('Toàn quyền');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await account.getByRole('button', { name: 'Thu hồi quyền' }).click();
  await expect(dialog).toContainText('@hanguyen');
  expect(changes).toHaveLength(2);
  await dialog.getByRole('button', { name: 'Thu hồi quyền' }).click();
  await expect(account).toHaveCount(0);
  expect(changes).toEqual([
    { expectedRole: null, role: 'admin_viewer' },
    { expectedRole: 'admin_viewer', role: 'system_admin' },
    { expectedRole: 'system_admin', role: null },
  ]);
});
