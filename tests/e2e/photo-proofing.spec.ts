import { expect, test } from '@playwright/test';

test('project proofing displays ready groups and sends the chosen image ids', async ({ page }) => {
  const projectUrl = process.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
  test.skip(!projectUrl, 'Requires public Auth configuration; requests use local fixtures.');
  const id = (part: number) => `10000000-0000-4000-8000-${String(part).padStart(12, '0')}`;
  const ownerId = id(1);
  const projectId = id(2);
  const bookingId = id(3);
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: ownerId,
    email: 'client@example.test',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email' },
    user_metadata: { registration_role: 'client' },
    created_at: new Date().toISOString(),
    email_confirmed_at: new Date().toISOString(),
  };
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    sub: ownerId,
    aud: 'authenticated',
    exp: now + 3600,
    iat: now,
  })}.fixture`;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(
    ({ key, session }) => {
      localStorage.setItem('frameroom.language', 'en');
      localStorage.setItem(key, JSON.stringify(session));
    },
    {
      key: `sb-${new URL(projectUrl!).hostname.split('.')[0]}-auth-token`,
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
  await page.route(`${projectUrl}/**`, (route) => route.fulfill({ json: user }));
  let ready = false;
  let picked: string[] = [];
  const projectPath = `/v1/creative-projects/${projectId}`;
  const bookingPath = `/v1/bookings/${bookingId}`;
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me') data = { id: ownerId, displayName: 'Client', roles: ['client'] };
    if (path === projectPath)
      data = {
        id: projectId,
        ownerId,
        bookingId,
        canAccessBooking: true,
        title: 'Portrait session',
      };
    if (path === `${bookingPath}/workspace`)
      data = {
        booking: { id: bookingId, projectId, status: 'proofing' },
        isClient: true,
        isProvider: false,
        room: null,
        gallery: {
          round: 1,
          status: 'open_for_selection',
          groupingStatus: ready ? 'ready' : 'running',
        },
        proofing: { mode: 'select', quota: 2, revisions: 1 },
        images: [5, 6, 7].map((part) => ({
          id: id(part),
          caption: `Frame ${part}`,
          url: '/src/assets/genres/portrait.webp',
          proofRound: 1,
          provenance: 'captured',
          similarityGroupKey: ready && part < 7 ? id(5) : null,
        })),
        selections: [],
        photoFeedback: [],
        deliveries: [],
      };
    if (path === `${bookingPath}/selections` && route.request().method() === 'POST') {
      picked = route.request().postDataJSON().imageIds;
      data = { ok: true };
    }
    return route.fulfill({ json: { data } });
  });
  await page.goto(`/projects/${projectId}?tab=photos`);
  await expect(page.getByRole('tab', { name: 'Photos & retouching' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByText('Grouping similar photos…')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Selected: Frame 5' }).check();
  ready = true;
  await page.getByRole('button', { name: 'Compare photos' }).click();
  const dialog = page.getByRole('dialog', { name: 'Compare photos' });
  await expect(dialog.getByRole('checkbox').first()).toBeChecked();
  await expect(dialog.getByRole('img')).toHaveCount(2);
  await page.setViewportSize({ width: 375, height: 850 });
  await dialog.getByRole('button', { name: 'Photo B' }).click();
  await dialog.getByRole('checkbox').check();
  await page.keyboard.press('Escape');
  await expect(page.getByText(/2\/2/)).toBeVisible();
  await page.getByRole('button', { name: 'Submit selection' }).click();
  await expect.poll(() => picked).toEqual([id(5), id(6)]);
});
