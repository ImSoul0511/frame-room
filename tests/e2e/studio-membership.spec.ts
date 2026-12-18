import { test, expect } from '@playwright/test';
import { mockSession } from './session-fixture';

const user = '11111111-1111-4111-8111-111111111111';
const studio = '22222222-2222-4222-8222-222222222222';
const peer = '33333333-3333-4333-8333-333333333333';
const base = '/v1/studios/' + studio;
const account = {
  id: user,
  roles: ['client', 'photographer', 'studio_manager'],
  displayName: 'Mai',
  userName: 'mai',
};
const profile = {
  id: studio,
  name: 'Daylight',
  userName: 'daylight',
  genres: ['portrait'],
  address: '1 Test',
  city: 'Hà Nội',
  description: 'Portraits',
};

test('team controls require confirmation, protect the last manager and preserve context', async ({
  page,
}) => {
  await mockSession(page, user);
  await page.addInitScript(() => localStorage.setItem('frameroom.language', 'en'));
  await page.setViewportSize({ width: 375, height: 840 });
  let role = 'manager';
  const mutations: string[] = [];
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me') data = account;
    if (path === '/v1/me/studios') data = [{ ...profile, role: 'manager' }];
    if (path === base + '/team')
      data = [
        {
          userId: user,
          displayName: 'Mai',
          userName: 'mai',
          role: 'manager',
          photographerId: null,
        },
        { userId: peer, displayName: 'Lan', userName: 'lan', role, photographerId: peer },
      ];
    if (path === base + '/members/' + peer) {
      mutations.push(request.method());
      role = request.postDataJSON().role;
      data = { userId: peer, role };
    }
    if (path.endsWith('/availability-setting')) data = { availabilityPublic: false };
    return route.fulfill({ json: { data } });
  });
  const url = '/studio/' + studio;
  await page.goto(url + '?tab=team');
  const team = page.locator('.studio-team');
  await expect(team.getByText('You', { exact: true })).toBeVisible();
  const lan = team.locator('.studio-team-row').filter({ hasText: '@lan' });
  await expect(lan.locator('.studio-team-role-chip')).toHaveText([
    'Studio manager',
    'Photographer',
  ]);
  await team.getByRole('button', { name: 'Sent invitations (0)' }).click();
  await expect(team.getByText('No invitations sent yet.')).toBeVisible();
  await expect(team.locator('.studio-team-row')).toHaveCount(0);
  await page.screenshot({
    path: '.artifacts/studio-invitations-empty-mobile-light.png',
    fullPage: true,
  });
  await team.getByRole('button', { name: 'Members (2)' }).click();
  await expect(team.getByRole('button', { name: 'Remove member' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Leave studio' })).toHaveCount(0);
  await team.getByLabel('Name or username').fill('lan');
  await expect(team.locator('.studio-team-row')).toHaveCount(1);
  await team.getByLabel('More actions for Lan').click();
  await team.getByRole('button', { name: 'Remove member' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/lose studio access/)).toBeVisible();
  await page.keyboard.press('Escape');
  expect(mutations).toEqual([]);
  await team.getByLabel('More actions for Lan').click();
  await team.getByRole('button', { name: 'Remove manager permissions' }).click();
  await dialog.getByRole('button', { name: 'Remove manager permissions' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(lan.locator('.studio-team-role-chip')).toHaveText(['Photographer']);
  await team.getByLabel('Name or username').clear();
  await expect(team.getByText(/Appoint another manager/)).toBeHidden();
  await team.getByLabel('More actions for Mai').focus();
  await page.keyboard.press('Enter');
  await expect(team.getByText(/Appoint another manager/)).toBeVisible();
  await expect(team.getByRole('button', { name: 'Remove manager permissions' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(team.getByText(/Appoint another manager/)).toBeHidden();
  await expect(team.getByLabel('More actions for Mai')).toBeFocused();
  expect(mutations).toEqual(['PATCH']);
  await expect(page).toHaveURL(url + '?tab=team');
  await page.locator('.studio-rail').getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('button', { name: 'Leave studio' })).toBeDisabled();
  await expect(page.getByText(/Appoint another manager/)).toBeVisible();
});

test('leaving via membership settings waits for success and clears access', async ({ page }) => {
  await mockSession(page, user);
  let attempts = 0;
  let left = false;
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me') data = { ...account, roles: ['client', 'photographer'] };
    if (path === '/v1/me/studios') data = left ? [] : [{ ...profile, role: 'photographer' }];
    if (path === base + '/members/' + user) {
      expect(route.request().method()).toBe('DELETE');
      attempts++;
      if (attempts === 1)
        return route.fulfill({
          status: 409,
          json: {
            error: {
              code: 'CONFLICT',
              message: 'Assigned',
              details: [{ reason: 'active_booking_assignments' }],
            },
          },
        });
      left = true;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: { data } });
  });
  const settings = '/studio/' + studio + '?tab=settings';
  await page.goto(settings);
  const leave = page.getByRole('button', { name: 'Rời studio', exact: true });
  await leave.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/Quyền truy cập được cấp riêng/)).toBeVisible();
  expect(attempts).toBe(0);
  const confirm = dialog.getByRole('button', { name: 'Rời studio', exact: true });
  await confirm.click();
  await expect(dialog.getByRole('alert')).toContainText('lịch chụp đang phụ trách');
  await expect(page).toHaveURL(settings);
  await confirm.click();
  await expect(page).toHaveURL('/studio');
  expect(attempts).toBe(2);
  await page.goto(settings);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(leave).toHaveCount(0);
});

test('studio member avatars stay 40px and centered with portraits, initials and multiple roles', async ({
  page,
}) => {
  await mockSession(page, user);
  await page.addInitScript(() => {
    localStorage.setItem('frameroom.language', 'en');
    localStorage.setItem('frameroom.theme', 'light');
  });
  const images = {
    'portrait.svg': [600, 1200],
    'landscape.svg': [2000, 900],
    'square.svg': [18, 18],
  } as const;
  const members = [
    {
      userId: user,
      displayName: 'Mai Tran',
      userName: 'mai',
      avatarPath: 'portrait.svg',
      role: 'manager',
      photographerId: user,
    },
    {
      userId: peer,
      displayName: 'AlexandriaWithAVeryLongName Navarro',
      userName: 'alexandria_studio_photography',
      avatarPath: 'landscape.svg',
      role: 'manager',
      photographerId: peer,
    },
    {
      userId: 'square',
      displayName: 'Lan',
      userName: 'lan',
      avatarPath: 'square.svg',
      role: 'photographer',
    },
    {
      userId: 'initials',
      displayName: 'Kim Nguyen',
      userName: 'kim',
      avatarPath: null,
      role: 'photographer',
    },
    {
      userId: 'broken',
      displayName: 'Hoa Do',
      userName: 'hoa',
      avatarPath: 'broken.svg',
      role: 'photographer',
    },
  ];
  const invitations = [
    {
      id: 'invite',
      displayName: 'Bao',
      userName: 'bao',
      role: 'photographer',
      status: 'pending',
      createdAt: '2026-12-17T00:00:00Z',
      avatarPath: 'square.svg',
    },
    ...[
      { displayName: 'Hanh', status: 'accepted' },
      { displayName: 'Minh', status: 'declined' },
      { displayName: 'Trang', status: 'revoked' },
    ].map((invite) => ({
      ...invite,
      id: invite.status,
      userName: invite.displayName.toLowerCase(),
      role: 'manager',
      createdAt: '2026-12-16T00:00:00Z',
      avatarPath: null,
    })),
  ];
  await page.route('**/storage/v1/object/public/avatars/*', (route) => {
    const file = new URL(route.request().url()).pathname.split('/').at(-1)!;
    const size = images[file as keyof typeof images];
    return size
      ? route.fulfill({
          contentType: 'image/svg+xml',
          body: `<svg xmlns="http://www.w3.org/2000/svg" width="${size[0]}" height="${size[1]}"><rect width="100%" height="100%" fill="teal"/></svg>`,
        })
      : route.fulfill({ status: 404 });
  });
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!path.startsWith('/v1/')) return route.fallback();
    if (path === '/v1/invitations/invite') {
      expect(route.request().method()).toBe('PATCH');
      expect(route.request().postDataJSON()).toEqual({ status: 'revoked' });
      invitations[0].status = 'revoked';
      return route.fulfill({ json: { data: invitations[0] } });
    }
    const data =
      path === '/v1/me'
        ? account
        : path === '/v1/me/studios'
          ? [{ ...profile, role: 'manager' }]
          : path === base + '/team'
            ? members
            : path === base + '/invitations'
              ? invitations
              : [];
    return route.fulfill({ json: { data } });
  });
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.goto('/studio/' + studio + '?tab=team');
  const rows = page.locator('.studio-team-row');
  await expect(rows).toHaveCount(5);
  await expect(page.getByRole('heading', { level: 1, name: 'Members' })).toHaveCount(1);
  await expect(rows.nth(1).locator('.studio-team-role-chip')).toHaveText([
    'Studio manager',
    'Photographer',
  ]);
  await expect(rows.nth(3).locator('.user-avatar')).toHaveText('KN');
  await expect(rows.nth(4).locator('.user-avatar')).toHaveText('HD');
  for (const [index, filename] of Object.keys(images).entries()) {
    await expect
      .poll(() =>
        rows
          .nth(index)
          .locator('.user-avatar img')
          .evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]),
      )
      .toEqual(images[filename as keyof typeof images]);
  }
  for (const [width, theme] of [
    [1280, 'light'],
    [1280, 'dark'],
    [375, 'dark'],
    [320, 'light'],
  ] as const) {
    await page.setViewportSize({ width, height: 840 });
    const root = page.locator('html');
    if ((await root.getAttribute('data-theme')) !== theme)
      await page.locator('.theme-switcher').click();
    await expect(root).toHaveAttribute('data-theme', theme);
    const search = await page.locator('.studio-team-filters .astryx-text-input').boundingBox();
    const filter = await page.locator('.studio-team-filters .fr-selector-control').boundingBox();
    expect(search?.height).toBe(44);
    expect(filter?.height).toBe(search?.height);
    if (width >= 700) expect(filter?.y).toBe(search?.y);
    for (const row of await rows.all()) {
      const avatar = row.locator('.user-avatar');
      for (const property of ['width', 'height', 'min-width', 'min-height']) {
        await expect(avatar).toHaveCSS(property, '40px');
      }
      await expect(avatar).toHaveCSS('border-radius', '50%');
      await expect(avatar).toHaveCSS('overflow', 'hidden');
      const img = avatar.locator('img');
      if (await img.count()) {
        await expect(img).toHaveCSS('width', '40px');
        await expect(img).toHaveCSS('height', '40px');
        await expect(img).toHaveCSS('object-fit', 'cover');
      }
      const metrics = await row.evaluate((el) => {
        const bounds = (selector: string) => el.querySelector(selector)!.getBoundingClientRect();
        const center = (rect: DOMRect) => (rect.top + rect.bottom) / 2;
        const avatar = bounds('.user-avatar');
        const identity = bounds('.studio-team-identity');
        const role = bounds('.studio-team-role');
        const menu = bounds('.studio-overflow summary');
        return {
          avatarCenter: center(avatar),
          identityCenter: center(identity),
          roleCenter: center(role),
          mobileCenter: (identity.top + role.bottom) / 2,
          menuCenter: center(menu),
          identityLeft: identity.left,
          avatarRight: avatar.right,
          overflow: el.scrollWidth - el.clientWidth,
        };
      });
      expect(Math.abs(metrics.menuCenter - metrics.avatarCenter)).toBeLessThanOrEqual(1);
      if (width >= 700) {
        expect(Math.abs(metrics.identityCenter - metrics.avatarCenter)).toBeLessThanOrEqual(1);
        expect(Math.abs(metrics.roleCenter - metrics.avatarCenter)).toBeLessThanOrEqual(1);
      } else {
        expect(Math.abs(metrics.mobileCenter - metrics.avatarCenter)).toBeLessThanOrEqual(2);
      }
      expect(metrics.identityLeft).toBeGreaterThan(metrics.avatarRight);
      expect(metrics.overflow).toBeLessThanOrEqual(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({
      path: `.artifacts/studio-members-${width}-${theme}.png`,
      fullPage: true,
    });
    await page.getByRole('button', { name: 'Sent invitations (4)' }).click();
    await expect(rows).toHaveCount(4);
    await expect(rows.first()).toContainText('@bao');
    await expect(rows.first().locator('time')).toHaveAttribute('datetime', '2026-12-17T00:00:00Z');
    await expect(rows.locator('.status')).toHaveText([
      'Pending',
      'Accepted',
      'Declined',
      'Revoked',
    ]);
    await expect(rows.locator('.studio-overflow')).toHaveCount(1);
    await expect(page.getByLabel('Name or username')).toHaveCount(0);
    await page.screenshot({
      path: `.artifacts/studio-invitations-${width}-${theme}.png`,
      fullPage: true,
    });
    await page.getByRole('button', { name: 'Members (5)' }).click();
  }
  const sent = page.getByRole('button', { name: 'Sent invitations (4)' });
  await sent.click();
  await page.reload();
  await expect(sent).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('More actions for Bao').click();
  await page.getByRole('button', { name: 'Revoke invitation' }).click();
  const dialog = page.getByRole('dialog', { name: 'Revoke invitation' });
  await expect(dialog).toBeVisible();
  await expect(rows.first().locator('.status')).toHaveText('Pending');
  await dialog.getByRole('button', { name: 'Revoke invitation' }).click();
  await expect(rows.first().locator('.status')).toHaveText('Revoked');
  await expect(rows.locator('.studio-overflow')).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 840 });
  await page.getByLabel('Language', { exact: true }).click();
  await page.getByRole('option', { name: 'Tiếng Việt', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Lời mời đã gửi (4)' })).toBeVisible();
  await expect(rows.first().locator('.status')).toHaveText('Đã thu hồi');
  await page.getByRole('button', { name: 'Thành viên (5)' }).click();
  await expect(page.getByLabel('Tên hoặc tên người dùng')).toBeVisible();
  await expect(rows.first().locator('.studio-team-role-chip')).toHaveText([
    'Quản lý studio',
    'Nhiếp ảnh gia',
  ]);
  await page.screenshot({ path: '.artifacts/studio-members-375-light-vi.png', fullPage: true });
});
