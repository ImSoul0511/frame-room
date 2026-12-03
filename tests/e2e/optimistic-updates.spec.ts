import { expect, test, type Page } from '@playwright/test';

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

test('studio managers without a photographer profile have no personal portfolio navigation', async ({
  page,
}) => {
  await prepare(page);
  await page.route('**/v1/me', (route) =>
    route.fulfill({
      json: { data: { ...profile, roles: ['client', 'studio_manager'] } },
    }),
  );
  await page.goto('/projects');
  await expect(page.locator('a[href="/portfolio"]')).toHaveCount(0);
  await expect(page.locator('.photographer-account-nav a[href="/studio"]')).toBeVisible();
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
    await page.getByRole('button', { name: 'Start an idea' }).click();
    await page.getByRole('textbox', { name: /^Project name/ }).fill('Instant project');
    await page.getByRole('textbox', { name: /^Describe your idea/ }).fill('A warm portrait shoot');
    await page.getByRole('button', { name: 'Create project', exact: true }).click();
    try {
      const card = page.locator('.project-card').filter({ hasText: 'Instant project' });
      await expect(card).toBeVisible();
      await expect(card).toHaveAttribute('aria-disabled', 'true');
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
    await expect(page.locator('.project-card')).toHaveCount(0);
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
  await page.getByRole('button', { name: 'Start an idea' }).click();
  await page.getByRole('textbox', { name: /^Project name/ }).fill('Instant project');
  await page.getByRole('textbox', { name: /^Describe your idea/ }).fill('A warm portrait shoot');
  await page.getByRole('button', { name: 'Create project', exact: true }).click();
  try {
    await expect(page.locator('.project-card')).toHaveAttribute('aria-disabled', 'true');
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
  await expect(page.locator('.settings-avatar-card')).toBeVisible();
  await page.screenshot({ path: '.artifacts/settings-avatar.png', fullPage: true });
  await page.getByRole('textbox', { name: /^Display name/ }).fill('Changed Name');
  await page.getByRole('button', { name: /^Save/ }).click();
  try {
    await expect(page.locator('.settings-avatar-card-name')).toHaveText('Changed Name');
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
    await expect(page.locator('.settings-avatar-card-name')).toHaveText('Tên mới');
  } finally {
    gate.release();
  }
  await expect(page.locator('.settings-avatar-card-name')).toHaveText('Original Name');
  await expect(page.locator('.form-stack [role="alert"]').first()).toBeVisible();
});
