import { expect, test, type Page } from '@playwright/test';
import { mockSession } from './session-fixture';
import { expectReadableText } from './text-contrast';

const userId = '11111111-1111-4111-8111-111111111111';
const id = '22222222-2222-4222-8222-222222222222';
const createdAt = '2026-12-13T05:00:00Z';

async function prepare(page: Page, roles: string[], destination = '/admin') {
  await mockSession(page, userId);
  const report = {
    id,
    targetType: 'portfolio',
    reason: 'spam',
    status: 'open',
    outcome: null,
    createdAt,
    description: 'Bài đăng lặp lại',
  };
  const data: Record<string, unknown> = {
    '/v1/me': { id: userId, displayName: 'Minh', userName: 'minh', roles },
    '/v1/admin/reports': [report],
    [`/v1/admin/reports/${id}`]: { report, target: { title: 'Bộ ảnh mùa thu' }, history: [] },
    '/v1/admin/review-reassessments': [
      { id, rating: 4, comment: 'Đã chỉnh sửa', reassessmentRequestedAt: createdAt, history: [] },
    ],
    '/v1/admin/booking-issues': { items: [], hasNext: false },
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
    await page.getByRole('button', { name: 'Xem báo cáo' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Bài đăng lặp lại')).toBeVisible();
    await expect(dialog.getByLabel('Lý do quyết định')).toHaveCount(viewer ? 0 : 1);
    await expect(dialog.getByRole('button', { name: 'Ẩn nội dung báo cáo' })).toHaveCount(
      viewer ? 0 : 1,
    );
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Xem đánh giá' }).click();
    await expect(dialog.getByText('Đã chỉnh sửa')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Duyệt hiển thị' })).toHaveCount(
      viewer ? 0 : 1,
    );
    await page.keyboard.press('Escape');
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    await page.getByRole('link', { name: 'Tranh chấp lịch chụp' }).click();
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
  const account = list.locator('.admin-account-record').filter({ hasText: '@hanguyen' });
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

for (const width of [1280, 375]) {
  test(`admin console layout and report review at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 812 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => localStorage.setItem('frameroom.theme', 'light'));
    await prepare(page, ['system_admin']);
    const shell = page.locator('.admin-workspace');
    const sidebar = shell.locator('.admin-sidebar');
    const toolbar = shell.locator('.admin-topbar');
    const main = shell.locator('main');
    const section = main.locator('.admin-surface').first();
    const report = section.getByRole('listitem');
    const inspect = report.getByRole('button', { name: 'Xem báo cáo' });
    await expect(sidebar.getByText('FrameRoom')).toBeVisible();
    await expect(sidebar.getByRole('navigation').getByRole('link').first()).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(toolbar.getByText('Minh')).toBeVisible();
    await expect(report.getByText('Bộ ảnh', { exact: true })).toBeVisible();
    await expect(report.locator('time')).toHaveAttribute('datetime', createdAt);
    await expect(report.locator('.admin-state')).toBeVisible();
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') await toolbar.locator('.theme-switcher').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const [side, content, bar, frame] = await Promise.all([
        sidebar.boundingBox(),
        main.boundingBox(),
        toolbar.boundingBox(),
        shell.boundingBox(),
      ]);
      expect(frame!.height).toBeGreaterThanOrEqual(812);
      if (width === 1280) {
        expect(side!.x + side!.width).toBeLessThanOrEqual(content!.x + 1);
        expect(side!.height).toBeCloseTo(frame!.height);
      } else {
        expect(side!.y + side!.height).toBeLessThanOrEqual(bar!.y + 1);
        expect(bar!.y + bar!.height).toBeLessThanOrEqual(content!.y + 1);
      }
      expect(await shell.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
        await section.evaluate((el) => getComputedStyle(el).backgroundColor),
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await expectReadableText(report.locator('time'));
      await expectReadableText(report.locator('.admin-state'));
      await expectReadableText(sidebar.getByRole('link').first());
      await page.screenshot({
        path: testInfo.outputPath('admin-' + theme + '.png'),
        fullPage: true,
      });
      await inspect.click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByText('Bộ ảnh mùa thu')).toBeVisible();
      await expectReadableText(dialog.getByText('Bài đăng lặp lại'));
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: testInfo.outputPath('admin-report-' + theme + '.png') });
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(inspect).toBeFocused();
    }
    await toolbar.getByRole('combobox').click();
    await page.getByRole('option', { name: 'English' }).click();
    await expect(sidebar.getByText('Admin Portal')).toBeVisible();
    await expect(main.getByRole('heading', { name: 'Content moderation' })).toBeVisible();
    await expect(report.getByRole('button', { name: 'Inspect report' })).toBeVisible();
  });
}

test('admin report decisions retain the reason on failure and update the queue on retry', async ({
  page,
}) => {
  await prepare(page, ['system_admin']);
  const submitted: unknown[] = [];
  const report = {
    id,
    targetType: 'portfolio',
    reason: 'spam',
    status: 'open',
    outcome: null,
    createdAt,
  };
  let resolved = false;
  await page.route('**/v1/admin/reports', (route) =>
    route.fulfill({
      json: { data: [resolved ? { ...report, status: 'resolved', outcome: 'dismissed' } : report] },
    }),
  );
  await page.route(`**/v1/admin/reports/${id}`, (route) =>
    route.fulfill({
      json: {
        data: {
          report: {
            ...report,
            status: resolved ? 'resolved' : 'open',
            outcome: resolved ? 'dismissed' : null,
            description: 'Bài đăng lặp lại',
          },
          target: { title: 'Bộ ảnh mùa thu' },
          history: [],
        },
      },
    }),
  );
  await page.route(`**/v1/admin/reports/${id}/decisions`, (route) => {
    submitted.push(route.request().postDataJSON());
    if (submitted.length === 1) return route.fulfill({ status: 503, json: {} });
    resolved = true;
    return route.fulfill({
      json: { data: { ...report, status: 'resolved', outcome: 'dismissed' } },
    });
  });
  await page.getByRole('button', { name: 'Xem báo cáo' }).click();
  const dialog = page.getByRole('dialog');
  const reason = dialog.getByLabel('Lý do quyết định');
  const dismiss = dialog.getByRole('button', { name: 'Bác bỏ báo cáo' });
  await expect(dismiss).toBeDisabled();
  await reason.fill('Reviewed against the content guidelines');
  await dismiss.click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(reason).toHaveValue('Reviewed against the content guidelines');
  await dismiss.click();
  await expect(dialog.getByRole('status')).toBeVisible();
  await expect(reason).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.admin-report-record .admin-state')).toHaveAttribute(
    'data-state',
    'dismissed',
  );
  expect(submitted).toEqual(
    Array(2).fill({ decision: 'dismissed', reason: 'Reviewed against the content guidelines' }),
  );
});

test('admin reviews a no-show and confirms cancellation with the current report and booking version', async ({
  page,
}) => {
  await prepare(page, ['system_admin']);
  const issue = {
    id: userId,
    bookingId: id,
    version: 3,
    serviceName: 'Chụp nhóm',
    status: 'confirmed',
    byClient: false,
    reason: 'Khách không đến',
    scheduledStart: createdAt,
    createdAt,
  };
  let body: unknown;
  await page.route('**/v1/admin/booking-issues?page=1', (route) =>
    route.fulfill({ json: { data: { items: body ? [] : [issue], hasNext: false } } }),
  );
  await page.route('**/v1/admin/bookings/' + id + '/issue', (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ json: { data: { open: false } } });
  });
  await page.getByRole('link', { name: 'Tranh chấp lịch chụp' }).click();
  await page.getByRole('button', { name: 'Xem xét phản ánh' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(issue.reason);
  const cancel = dialog.getByRole('button', { name: /Hủy/ }).last();
  await expect(cancel).toBeDisabled();
  await dialog.getByLabel('Phản hồi của quản trị viên').fill(' Đã kiểm tra với hai bên ');
  page.once('dialog', (prompt) => prompt.accept());
  await cancel.click();
  await expect
    .poll(() => body)
    .toEqual({
      issueId: issue.id,
      version: issue.version,
      cancel: true,
      reason: 'Đã kiểm tra với hai bên',
    });
  await expect(page.getByText(issue.reason)).toHaveCount(0);
});

test('admin booking completion list places and releases versioned holds', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await prepare(page, ['system_admin']);
  let booking = {
    id,
    serviceName: 'Ảnh chân dung',
    version: 2,
    completionDueAt: createdAt,
    completionHoldAt: null as string | null,
    completionRemainingMs: null as number | null,
    interventions: [] as { id: string; event: string; reason: string; occurredAt: string }[],
  };
  const mutations: unknown[] = [];
  await page.route('**/v1/admin/booking-completions?page=1', (route) =>
    route.fulfill({ json: { data: { items: [booking], hasNext: false } } }),
  );
  await page.route(`**/v1/admin/bookings/${id}/completion-hold`, (route) => {
    const body = route.request().postDataJSON();
    mutations.push(body);
    expect(body.version).toBe(booking.version);
    booking = {
      ...booking,
      version: booking.version + 1,
      completionHoldAt: body.hold ? createdAt : null,
      completionRemainingMs: body.hold ? 3600000 : null,
      interventions: [
        {
          id: String(booking.version),
          event: body.hold ? 'held' : 'resumed',
          reason: body.reason,
          occurredAt: createdAt,
        },
        ...booking.interventions,
      ],
    };
    return route.fulfill({ json: { data: booking } });
  });
  await page.getByRole('link', { name: 'Tranh chấp lịch chụp' }).click();
  const row = page.locator('.admin-booking-record');
  const detail = page.getByRole('dialog');
  for (const [index, action] of ['Tạm giữ do tranh chấp', 'Gỡ tạm giữ'].entries()) {
    await row.getByRole('button', { name: action }).click();
    await expect(detail.getByRole('button', { name: action })).toBeDisabled();
    await detail.getByLabel('Lý do').fill('  Checked booking evidence  ');
    await detail.getByRole('button', { name: action }).click();
    await expect(detail).toHaveCount(0);
    await expect(row.locator('.admin-booking-state')).toHaveAttribute(
      'data-hold',
      String(index === 0),
    );
    if (index === 0) {
      await row.locator('summary').click();
      await expect(row.locator('.admin-history')).toContainText('Checked booking evidence');
      await page.screenshot({ path: '.artifacts/recovery-disputes.png', fullPage: true });
    }
  }
  expect(mutations).toEqual([
    { hold: true, version: 2, reason: 'Checked booking evidence' },
    { hold: false, version: 3, reason: 'Checked booking evidence' },
  ]);
});
