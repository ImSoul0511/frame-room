import { expect, test, type Page } from '@playwright/test';
import { expectReadableText } from './text-contrast';

const userId = '11111111-1111-4111-8111-111111111111';
const projectId = '22222222-2222-4222-8222-222222222222';
const profile = {
  id: userId,
  displayName: 'Original Name',
  userName: 'optimistic',
  roles: ['client'],
};

async function prepare(page: Page, language = 'en') {
  const projectUrl = process.env.VITE_SUPABASE_URL;
  test.skip(!projectUrl, 'Requires a configured public Auth client; all requests are fixtures.');
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: userId,
    email: 'optimistic@example.test',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email' },
    user_metadata: { registration_role: 'client' },
    created_at: new Date().toISOString(),
    email_confirmed_at: new Date().toISOString(),
  };
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: userId, aud: 'authenticated', exp: now + 3600, iat: now })}.fixture`;
  await page.addInitScript(
    ({ key, session, language }) => {
      localStorage.setItem('frameroom.language', language);
      localStorage.setItem(key, JSON.stringify(session));
    },
    {
      key: `sb-${new URL(projectUrl!).hostname.split('.')[0]}-auth-token`,
      language,
      session: {
        access_token: token,
        refresh_token: 'fixture',
        token_type: 'bearer',
        expires_at: now + 3600,
        expires_in: 3600,
        user,
      },
    },
  );
  await page.route(`${new URL(projectUrl!).origin}/**`, (route) => route.abort());
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const data =
      path === '/v1/me'
        ? profile
        : path === `/v1/creative-projects/${projectId}`
          ? {
              id: projectId,
              ownerId: userId,
              title: 'Instant project',
              idea: 'A warm portrait shoot',
              bookingId: null,
              brief: null,
              selectedArtifactIds: [],
              referencePaths: [],
              version: 1,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            }
          : [];
    return route.fulfill({ json: { data } });
  });
}

test('studio managers without a photographer profile can manage studio portfolios', async ({
  page,
}) => {
  await prepare(page);
  await page.route('**/v1/me', (route) =>
    route.fulfill({
      json: { data: { ...profile, roles: ['client', 'studio_manager'] } },
    }),
  );
  await page.goto('/projects');
  await expect(page.locator('.photographer-account-nav a[href="/portfolio"]')).toBeVisible();
  await expect(page.locator('.photographer-account-nav a[href="/studio"]')).toBeVisible();
});

test('projects show names, ownership and update dates in a readable list', async ({ page }) => {
  await prepare(page, 'vi');
  await page.addInitScript(() => localStorage.setItem('frameroom.theme', 'dark'));
  const updatedAt = '2026-12-12T06:00:00.000Z';
  await page.route('**/v1/creative-projects', (route) =>
    route.fulfill({
      json: {
        data: [
          { id: projectId, title: 'Chụp đồ uống', idea: 'Ánh sáng tự nhiên', updatedAt },
          {
            id: userId,
            title: 'Chân dung cuối năm',
            idea: 'Chụp ngoài trời vào buổi chiều',
            studioName: 'Studio Ánh Sáng',
            updatedAt,
          },
          {
            id: '33333333-3333-4333-8333-333333333333',
            title: 'Ảnh sản phẩm mới',
            idea: 'Tông nền trung tính',
            updatedAt,
          },
        ],
      },
    }),
  );
  await page.setViewportSize({ width: 1366, height: 780 });
  await page.goto('/projects');
  await expect(page.getByRole('heading', { name: 'Dự án của bạn', exact: true })).toBeVisible();
  const create = page.getByRole('button', { name: 'Dự án mới', exact: true });
  const personal = page.getByRole('link', { name: /Chụp đồ uống/ });
  const studio = page.getByRole('link', { name: /Chân dung cuối năm/ });
  await expect(personal).toHaveAttribute('href', `/projects/${projectId}`);
  await expect(personal.getByText('Cá nhân', { exact: true })).toBeVisible();
  await expect(personal.locator('time')).toHaveAttribute('datetime', updatedAt);
  await expect(studio.getByText('Studio Ánh Sáng', { exact: true })).toBeVisible();
  await expect(page.locator('.projects-index .botanical')).toHaveCount(0);
  await expectReadableText(create);
  await expectReadableText(personal.getByText('Ánh sáng tự nhiên', { exact: true }));
  await page.screenshot({ path: '.artifacts/projects-index-dark.png', fullPage: true });

  await page.setViewportSize({ width: 375, height: 800 });
  await expect(page.getByRole('link', { name: /Ảnh sản phẩm mới/ })).toBeVisible();
  await expect(page.locator('.project-list-columns')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.screenshot({ path: '.artifacts/projects-index-mobile.png', fullPage: true });

  await page.setViewportSize({ width: 1366, height: 780 });
  await page.getByRole('button', { name: 'Chuyển sang chế độ sáng' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expectReadableText(create);
  await expectReadableText(studio.getByText('Studio Ánh Sáng', { exact: true }));
  await page.screenshot({ path: '.artifacts/projects-index-light.png', fullPage: true });
});

function deferred() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

for (const width of [375, 1280]) {
  test(`new project appears before the response and rolls back on failure (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await prepare(page);
    const gate = deferred();
    await page.route('**/v1/creative-projects', async (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { data: [] } });
      await gate.promise;
      return route.fulfill({
        status: 409,
        json: { error: { code: 'CONFLICT', message: 'Rejected', details: [] } },
      });
    });
    await page.goto('/projects');
    await page.getByRole('button', { name: 'New project' }).click();
    await page.getByRole('textbox', { name: /^Project name/ }).fill('Instant project');
    await page.getByRole('textbox', { name: /^Describe your idea/ }).fill('A warm portrait shoot');
    await page.getByRole('button', { name: 'Create project', exact: true }).click();
    try {
      const project = page.getByRole('link', { name: /Instant project/ });
      await expect(project).toBeVisible();
      await expect(project).toHaveAttribute('aria-disabled', 'true');
      await expect(page.locator('.sync-status')).toHaveCount(0);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe('/projects');
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.screenshot({ path: `.artifacts/optimistic-${width}.png`, fullPage: true });
    } finally {
      gate.release();
    }
    await expect(page.getByRole('link', { name: /Instant project/ })).toHaveCount(0);
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
    await expect(page.getByRole('textbox', { name: /^Project name/ })).toHaveValue(
      'Instant project',
    );
    await expect(page.getByRole('button', { name: 'Create project', exact: true })).toBeEnabled();
  });
}

test('successful creation navigates using the real server ID', async ({ page }) => {
  await prepare(page);
  const gate = deferred();
  await page.route('**/v1/creative-projects', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { data: [] } });
    await gate.promise;
    return route.fulfill({
      json: { data: { id: projectId, title: 'Instant project', idea: 'A warm portrait shoot' } },
    });
  });
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByRole('textbox', { name: /^Project name/ }).fill('Instant project');
  await page.getByRole('textbox', { name: /^Describe your idea/ }).fill('A warm portrait shoot');
  await page.getByRole('button', { name: 'Create project', exact: true }).click();
  try {
    await expect(page.getByRole('link', { name: /Instant project/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  } finally {
    gate.release();
  }
  await expect(page).toHaveURL(`/projects/${projectId}`);
  await expect(page.getByRole('heading', { name: 'Instant project', exact: true })).toBeVisible();
  await expect(page.locator('.sync-status')).toHaveCount(0);
});

test('profile updates immediately and rolls back without a floating synchronization card', async ({
  page,
}) => {
  await prepare(page);
  const gate = deferred();
  await page.route('**/v1/me', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { data: profile } });
    await gate.promise;
    return route.fulfill({
      status: 409,
      json: {
        error: { code: 'CONFLICT', message: 'Taken', details: [{ reason: 'user_name_taken' }] },
      },
    });
  });
  await page.goto('/settings');
  await expect(page.locator('.settings-profile-panel .settings-avatar')).toBeVisible();
  await page.screenshot({ path: '.artifacts/settings-avatar.png', fullPage: true });
  await page.getByRole('textbox', { name: /^Display name/ }).fill('Changed Name');
  await page.getByRole('button', { name: /^Save/ }).click();
  try {
    await expect(page.locator('.settings-profile-panel .settings-avatar')).toHaveText('CN');
    await expect(page.locator('.avatar-trigger')).toHaveText('CN');
    await page.locator('.avatar-trigger').click();
    await expect(page).toHaveURL('/profile');
  } finally {
    gate.release();
  }
  await expect(page.locator('.avatar-trigger')).toHaveText('ON');
  await expect(page.locator('.sync-status')).toHaveCount(0);
});

test('failed saves show inline feedback without synchronization cards', async ({ page }) => {
  await prepare(page, 'vi');
  const gate = deferred();
  await page.route('**/v1/me', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { data: profile } });
    await gate.promise;
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto('/settings');
  await page.getByRole('textbox', { name: /^Tên hiển thị/ }).fill('Tên mới');
  await page.getByRole('button', { name: /^Lưu/ }).click();
  try {
    await expect(page.locator('.sync-status')).toHaveCount(0);
    await expect(page.locator('.settings-profile-panel .settings-avatar')).toHaveText('TM');
  } finally {
    gate.release();
  }
  await expect(page.locator('.settings-profile-panel .settings-avatar')).toHaveText('ON');
  await expect(page.locator('.form-stack [role="alert"]').first()).toBeVisible();
});
