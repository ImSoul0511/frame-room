import { test, expect } from '@playwright/test';

test('a sole studio manager creates a photographer profile without losing manager permissions', async ({
  page,
}) => {
  const projectUrl = process.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
  test.skip(!projectUrl, 'Requires configured Auth client; all requests use isolated fixtures.');
  const userId = '11111111-1111-4111-8111-111111111111';
  const studioId = '22222222-2222-4222-8222-222222222222';
  const photographerId = '33333333-3333-4333-8333-333333333333';
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: userId,
    email: 'manager@example.test',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email' },
    user_metadata: { registration_role: 'client' },
    created_at: new Date().toISOString(),
    email_confirmed_at: new Date().toISOString(),
  };
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: userId, aud: 'authenticated', role: 'authenticated', exp: now + 3600, iat: now })}.isolated-signature`;
  await page.addInitScript(
    ({ key, session }) => {
      localStorage.setItem('frameroom.language', 'en');
      localStorage.setItem(key, JSON.stringify(session));
    },
    {
      key: `sb-${new URL(projectUrl!).hostname.split('.')[0]}-auth-token`,
      session: {
        access_token: token,
        refresh_token: 'test-refresh',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: now + 3600,
        user,
      },
    },
  );
  await page.route(`${projectUrl}/**`, (route) => route.fulfill({ json: user }));
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let photographer: Record<string, unknown> | null = null;
  let invitationLookup: unknown;
  let sentInvitation: unknown;
  let inviteeView = false;
  let accepted = false;
  const inviteeId = '44444444-4444-4444-8444-444444444444';
  const incomingInvitation = {
    id: '66666666-6666-4666-8666-666666666666',
    studioId,
    studioName: 'Test Studio',
    inviterName: 'Studio owner',
    status: 'pending',
    role: 'manager',
  };
  const portfolioId = '55555555-5555-4555-8555-555555555555';
  let portfolio: Record<string, unknown> | undefined;
  let photoCaption: string | undefined;
  let uploads = 0;
  const attachedPhotos: string[] = [];
  let attachedAlbums: string[] | undefined;
  const studioPhotos: Partial<Record<'avatar' | 'cover', string>> = {};
  let studioUsername = 'test_studio';
  const memberMutations: string[] = [];
  const member = () => ({
    userId,
    role: 'manager',
    displayName: 'Manager',
    userName: 'manager',
    photographerId: photographer ? photographerId : null,
  });
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.includes('/members/') && route.request().method() !== 'GET')
      memberMutations.push(path);
    let data: unknown = [];
    if (path === '/v1/me')
      data = {
        id: userId,
        userName: 'manager',
        displayName: 'Manager',
        roles: inviteeView
          ? accepted
            ? ['client', 'photographer', 'studio_manager']
            : ['client', 'photographer']
          : photographer
            ? ['client', 'studio_manager', 'photographer']
            : ['client', 'studio_manager'],
        createdAt: new Date().toISOString(),
      };
    else if (path === '/v1/me/studios')
      data =
        inviteeView && !accepted
          ? []
          : [
              {
                id: studioId,
                name: 'Test Studio',
                userName: studioUsername,
                description: 'Portraits and editorial photography',
                city: 'Hồ Chí Minh',
                genres: ['portrait'],
                role: 'manager',
              },
            ];
    else if (path.endsWith('/team')) data = [member()];
    else if (path.endsWith('/dashboard')) data = { stats: {}, upcoming: [] };
    else if (path.endsWith('/username-availability'))
      data = {
        available:
          new URL(route.request().url()).searchParams.get('userName') === 'daylight_studio',
      };
    else if (path.endsWith('/availability-setting')) data = { availabilityPublic: false };
    else if (path === `/v1/studios/${studioId}/portfolios`) {
      portfolio = {
        ...route.request().postDataJSON(),
        id: portfolioId,
        studioId,
        ownerType: 'studio',
      };
      data = portfolio;
    } else if (path === '/v1/me/portfolios') data = portfolio ? [portfolio] : [];
    else if (path === `/v1/me/portfolios/${portfolioId}`)
      data = {
        portfolio,
        images: photoCaption
          ? [{ id: 'photo', caption: photoCaption, url: '/src/assets/genres/portrait.webp' }]
          : [],
      };
    else if (path === '/v1/uploads') {
      const { searchParams } = new URL(route.request().url());
      const bucket = searchParams.get('bucket');
      if (bucket === 'avatars' || bucket === 'profile-covers') {
        expect(searchParams.get('scopeId')).toBe(studioId);
        data = { storagePath: `studios/${studioId}/${bucket}.webp` };
      } else data = { storagePath: `${userId}/${portfolioId}/sample-${++uploads}.webp` };
    } else if (path === `/v1/studios/${studioId}/profile-images`) {
      const body = route.request().postDataJSON() as {
        kind: 'avatar' | 'cover';
        storagePath: string;
      };
      studioPhotos[body.kind] = body.storagePath;
      data = body;
    } else if (path === `/v1/studios/${studioId}` && route.request().method() === 'PATCH') {
      expect(route.request().postDataJSON()).toEqual({ userName: 'daylight_studio' });
      studioUsername = route.request().postDataJSON().userName;
      data = { id: studioId, userName: studioUsername };
    } else if (path === `/v1/studios/${studioId}`) {
      data = {
        userName: studioUsername,
        provider: {
          id: studioId,
          type: 'studio',
          displayName: 'Test Studio',
          genres: ['portrait'],
          styles: [],
          ratingAvg: null,
          reviewCount: 0,
          priceFrom: null,
        },
        avatarPath: studioPhotos.avatar,
        coverPath: studioPhotos.cover,
        services: [],
        portfolios: [],
        reviews: [],
      };
    } else if (path === `/v1/portfolios/${portfolioId}/images`) {
      photoCaption = route.request().postDataJSON().caption;
      attachedPhotos.push(photoCaption ?? '');
      data = { id: `photo-${attachedPhotos.length}`, caption: photoCaption };
    } else if (path === `/v1/portfolios/${portfolioId}`) {
      portfolio = {
        ...portfolio,
        coverUrl: '/src/assets/genres/portrait.webp',
        ...route.request().postDataJSON(),
      };
      data = portfolio;
    } else if (path === `/v1/studios/${studioId}/services`) {
      const body = route.request().postDataJSON();
      attachedAlbums = body.portfolioIds;
      data = { id: 'service', name: body.name, studioId };
    } else if (path.endsWith('/invitable-members')) {
      expect(route.request().method()).toBe('POST');
      expect(new URL(route.request().url()).search).toBe('');
      invitationLookup = route.request().postDataJSON();
      data = [{ id: inviteeId, displayName: 'Linh', userName: 'linh' }];
    } else if (path === `/v1/studios/${studioId}/invitations`) {
      if (route.request().method() === 'GET') {
        data = sentInvitation
          ? [
              {
                ...incomingInvitation,
                displayName: 'Linh',
                userName: 'linh',
                createdAt: '2026-10-10T00:00:00Z',
              },
            ]
          : [];
      } else {
        sentInvitation = route.request().postDataJSON();
        data = { ...incomingInvitation };
      }
    } else if (path === '/v1/me/invitations') {
      data = inviteeView && !accepted ? [incomingInvitation] : [];
    } else if (path === `/v1/invitations/${incomingInvitation.id}`) {
      accepted = route.request().postDataJSON().status === 'accepted';
      data = { ...incomingInvitation, status: 'accepted' };
    } else if (path === '/v1/photographers/me') {
      if (route.request().method() === 'POST')
        photographer = {
          ...route.request().postDataJSON(),
          id: photographerId,
          userId,
          styles: [],
          isHidden: false,
        };
      data = photographer;
    }
    await route.fulfill({ json: { data } });
  });
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Create studio' }).click();
  const createStudio = page.getByRole('dialog');
  const city = createStudio.locator('.fr-selector-field');
  await expect(city).toHaveClass(/fr-required-field/);
  await expect(city.locator('label')).toBeVisible();
  expect(
    await city.locator('label').evaluate((label) => getComputedStyle(label, '::after').content),
  ).toContain('*');
  await expect(createStudio.locator('.genre-choices legend .required-marker')).toHaveText('*');
  await expect(createStudio.locator('.fr-required-field')).toHaveCount(3);
  await createStudio.getByLabel(/Studio name/).fill('Demo Studio');
  await createStudio.getByLabel(/Address/).fill('123 Test');
  await createStudio.locator('button[type="submit"]').click();
  await expect(city.getByRole('button', { name: /City/ })).toBeFocused();
  await city.getByRole('button', { name: /City/ }).click();
  await page.getByRole('option', { name: /Ho Chi Minh/ }).click();
  await expect(city.locator('select:valid')).toHaveCount(1);
  await page.goto(`/studio/${studioId}`);
  await expect
    .poll(
      async () => ({
        url: page.url(),
        errors,
        heading: await page.locator('h1').allTextContents(),
      }),
      { timeout: 20000 },
    )
    .toEqual({
      url: expect.stringMatching(`/studio/${studioId}$`),
      errors: [],
      heading: ['Test Studio'],
    });
  await expect(page.locator('.studio-profile-header')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Public profile', exact: true })).toHaveAttribute(
    'target',
    '_blank',
  );
  await expect(page.getByRole('button', { name: 'Leave studio' })).toHaveCount(0);
  await page.locator('.studio-rail').getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('.studio-profile-header .profile-cover')).toBeVisible();
  await expect(page.getByLabel('About', { exact: true })).toHaveValue(
    'Portraits and editorial photography',
  );
  await expect(page.getByRole('link', { name: /Preview public profile/ })).toBeVisible();
  const rename = page.locator('.settings-page form');
  const username = rename.getByRole('textbox', { name: /Studio username/ });
  await username.fill('bad handle');
  await expect(rename.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  await username.fill('Already_Taken');
  await expect(rename.getByText('That username is already taken.')).toBeVisible();
  await expect(rename.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  await username.fill('Daylight_Studio');
  await expect(rename.getByText('This studio username is available.')).toBeVisible();
  await rename.getByRole('button', { name: 'Save changes' }).click();
  await expect(username).toHaveValue('daylight_studio');
  await expect(rename.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  await expect(page.getByRole('link', { name: /Preview public profile/ })).toHaveAttribute(
    'href',
    '/providers/studio/daylight_studio',
  );
  const fixture = {
    name: 'studio.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=',
      'base64',
    ),
  };
  await expect(page.getByRole('button', { name: 'Change avatar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change cover photo' })).toBeVisible();
  for (const [kind, selector, bucket] of [
    ['avatar', '.settings-media-item:has(.settings-avatar) input[type=file]', 'avatars'],
    ['cover', '.settings-media-item:has(.settings-cover) input[type=file]', 'profile-covers'],
  ] as const) {
    await page.locator(selector).setInputFiles(fixture);
    await page.getByRole('dialog').getByRole('button', { name: 'Use photo' }).click();
    await expect.poll(() => studioPhotos[kind]).toBe(`studios/${studioId}/${bucket}.webp`);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/studio/${studioId}[?]tab=settings$`));
  }
  await page.goto(`/studio/${studioId}`);
  await page.getByRole('button', { name: 'Team', exact: true }).click();
  await expect(page.getByText(/Appoint another manager/)).toBeHidden();
  await page.getByRole('button', { name: 'Create photographer profile', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /City/ }).click();
  await page.getByRole('option', { name: /Ho Chi Minh/ }).click();
  const contact = dialog.getByLabel(/Contact information/);
  await expect(contact).not.toHaveAttribute('aria-required', 'true');
  await expect(contact).toHaveValue('');
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => photographer).toMatchObject({ contactEmail: null });
  await expect(page.locator('.studio-team-role')).toContainText('Studio manager');
  await expect(page.locator('.studio-team-role')).toContainText('Photographer');
  await expect(page.getByRole('button', { name: 'Remove member' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Members' })).toBeVisible();
  await page.getByRole('button', { name: 'Invite member', exact: true }).click();
  await page.getByRole('combobox', { name: 'Role', exact: true }).click();
  await page.getByRole('option', { name: 'Manager', exact: true }).click();
  const lookup = page.getByRole('combobox', { name: 'Name, username or email' });
  await lookup.fill('Linh@Example.Test');
  await expect
    .poll(() => invitationLookup)
    .toEqual({ email: 'linh@example.test', role: 'manager' });
  await page.getByRole('option', { name: /Linh/ }).click();
  await expect(lookup).toHaveValue('Linh · @linh');
  await dialog.getByRole('button', { name: 'Invite member', exact: true }).click();
  await expect.poll(() => sentInvitation).toEqual({ userId: inviteeId, role: 'manager' });
  await page.getByRole('button', { name: 'Sent invitations (1)' }).click();
  const sent = page.getByRole('list', { name: 'Sent invitations' });
  await expect(sent.locator('.studio-team-role-chip')).toHaveText('Manager');
  await expect(sent.locator('.studio-team-role .status')).toHaveText('Pending');
  expect(photographer).not.toBeNull();
  expect(memberMutations).toEqual([]);

  await page.getByRole('button', { name: 'Services', exact: true }).click();
  await page.getByRole('button', { name: 'Add service', exact: true }).click();
  await dialog.getByLabel(/^Package name/).fill('Portrait session');
  await expect(dialog.getByLabel(/^Price \(VND\)/)).toHaveValue('1,500,000');
  await dialog.getByRole('button', { name: 'Create portfolio', exact: true }).click();
  const albumForm = page.getByRole('dialog', { name: 'Create portfolio' });
  await albumForm.getByLabel(/^Portfolio title/).fill('Portrait examples');
  await expect(
    albumForm.getByRole('button', { name: 'Save draft and attach album' }),
  ).toBeDisabled();
  await albumForm.locator('input[type=file]').setInputFiles(
    ['portrait.png', 'second.png'].map((name) => ({
      name,
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=',
        'base64',
      ),
    })),
  );
  await expect(albumForm.getByRole('img')).toHaveCount(2);
  const caption = albumForm
    .getByRole('article', { name: 'portrait.png' })
    .getByLabel('Image caption', { exact: true });
  await caption.fill('Window light');
  await albumForm.getByRole('button', { name: 'Back to service', exact: true }).click();
  await expect(dialog.getByRole('checkbox', { name: 'Portrait examples' })).toHaveCount(0);
  await expect(dialog.getByLabel(/^Package name/)).toHaveValue('Portrait session');
  await dialog.getByRole('button', { name: 'Continue creating album', exact: true }).click();
  await expect(caption).toHaveValue('Window light');
  await expect(albumForm.getByRole('button', { name: 'Confirm photo', exact: true })).toHaveCount(
    0,
  );
  expect(portfolio).toBeUndefined();
  expect(uploads).toBe(0);
  await expect(
    albumForm.getByRole('button', { name: 'Save draft and attach album' }),
  ).toBeEnabled();
  await expect(albumForm.getByRole('img', { name: 'Window light', exact: true })).toBeVisible();
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 375, height: 820 });
  expect(await albumForm.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true,
  );
  await albumForm.screenshot({ path: '.artifacts/service-album-editor.png' });
  await page.setViewportSize(desktop);
  await albumForm.getByRole('button', { name: 'Save draft and attach album', exact: true }).click();
  await expect(dialog.getByRole('checkbox', { name: 'Portrait examples' })).toBeChecked();
  expect(portfolio).toMatchObject({ status: 'draft' });
  expect(attachedPhotos.sort()).toEqual(['', 'Window light']);
  await dialog
    .locator('.service-portfolio-picker')
    .screenshot({ path: '.artifacts/service-album-picker.png' });
  await dialog.getByRole('button', { name: 'Create package', exact: true }).click();
  await expect.poll(() => attachedAlbums).toEqual([portfolioId]);

  inviteeView = true;
  await page.goto('/studio#studio-invitations');
  const invitations = page.locator('#studio-invitations');
  await expect(invitations).toContainText('Test Studio');
  await expect(invitations).toContainText('Manager');
  await invitations.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(page).toHaveURL(new RegExp(`/studio/${studioId}$`));
  await expect(page.getByRole('button', { name: 'Team', exact: true })).toBeVisible();
});
