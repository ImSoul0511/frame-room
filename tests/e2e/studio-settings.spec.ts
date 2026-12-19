import { test, expect, type Page } from '@playwright/test';
import { mockSession } from './session-fixture';
import { expectReadableText } from './text-contrast';

const actor = '11111111-1111-4111-8111-111111111111';
const studio = '22222222-2222-4222-8222-222222222222';
const longStudioName = 'Daybreak Studio for Portraits, Editorial Photography and Creative Projects';
const longUsername = 'daybreak_creative_photo_studio';

async function captureSettings(page: Page, scope: 'personal' | 'studio', locale: 'vi' | 'en') {
  const settings = page.locator('.settings-page');
  await expect(settings.locator('h1')).toHaveCount(1);
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => document.fonts.ready);
    for (const theme of ['light', 'dark']) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme)
        await page.locator('.theme-switcher').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const avatar = (await settings.locator('.settings-avatar').boundingBox())!;
      expect(avatar.width).toBeCloseTo(avatar.height, 1);
      expect(avatar.width).toBeGreaterThanOrEqual(70);
      expect(avatar.width).toBeLessThanOrEqual(82);
      const controls = await settings
        .locator('.astryx-text-input:visible, .fr-selector-control:visible')
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
      expect(controls.length).toBeGreaterThanOrEqual(3);
      expect(Math.max(...controls) - Math.min(...controls)).toBeLessThan(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await expectReadableText(settings.locator('h1'));
      await expectReadableText(settings.locator('.settings-button').first());
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({
        path: `.artifacts/settings-${scope}-${locale}-${width}-${theme}.png`,
        fullPage: true,
        animations: 'disabled',
      });
    }
  }
}

test('studio dashboard and settings preserve selected role, language, draft and updated identity', async ({
  page,
}) => {
  await mockSession(page, actor);
  await page.setViewportSize({ width: 375, height: 840 });
  await page.addInitScript(() => localStorage.setItem('frameroom.theme', 'dark'));
  const info = {
    id: studio,
    role: 'manager',
    name: 'Amber',
    userName: 'amber',
    description: 'Portraits',
    city: 'Hà Nội',
    district: '',
    address: '1 Test',
    contactEmail: null,
    genres: ['portrait'],
  };
  const writes: Record<string, unknown>[] = [];
  let settingsReads = 0;
  let availabilityPublic = false;
  await page.route('**/v1/**', (route) => {
    const req = route.request();
    const { pathname: path, searchParams } = new URL(req.url());
    let data: unknown = [];
    if (path === '/v1/me')
      data = {
        id: actor,
        roles: ['client', 'studio_manager', 'photographer'],
        displayName: 'Linh',
      };
    if (path === '/v1/me/studios') data = [info];
    if (path === `/v1/studios/${studio}/username-availability`)
      data = { available: searchParams.get('userName') !== 'already_taken' };
    if (path === '/v1/studios/' + studio) {
      if (req.method() === 'PATCH') {
        const input = req.postDataJSON();
        writes.push(input);
        if (input.userName === 'race_lost')
          return route.fulfill({
            status: 409,
            json: {
              error: {
                code: 'CONFLICT',
                message: 'Taken',
                details: [{ reason: 'user_name_taken' }],
              },
            },
          });
        Object.assign(info, input);
      }
      data = info;
    }
    if (path.endsWith('/team')) data = [{ userId: actor, role: 'manager' }];
    if (path.endsWith('/dashboard'))
      data = { stats: { bookings: 27, completed: 11, completedValue: '4200000' } };
    if (path.endsWith('/availability-setting')) {
      if (req.method() === 'PATCH') availabilityPublic = req.postDataJSON().availabilityPublic;
      else settingsReads++;
      data = { availabilityPublic };
    }
    if (path.endsWith('/schedule')) data = { bookings: [], blocks: [] };
    if (path === '/v1/bookings') {
      expect(searchParams.get('studioId')).toBe(studio);
      const upcoming = searchParams.get('studioStatus') === 'upcoming';
      data = [
        {
          id: upcoming ? 'shoot' : 'request',
          studioId: studio,
          clientId: 'customer',
          status: upcoming ? 'confirmed' : 'pending',
          scheduledStart: '2040-09-07T09:00:00Z',
          scheduledEnd: '2040-09-07T11:00:00Z',
          serviceName: upcoming ? 'Portrait' : 'Editorial',
        },
      ];
    }
    if (path === '/v1/creative-projects')
      data = [{ id: 'active', studioId: studio, title: 'Daylight' }];
    return route.fulfill({ json: { data } });
  });
  const base = '/studio/' + studio;
  await page.goto(base);
  const body = page.locator('.studio-body');
  await expect(body.locator('.stats-grid')).toContainText('4.200.000');
  for (const href of ['/projects/active', '/bookings/shoot', '/bookings/request'])
    await expect(body.locator('a[href="' + base + href + '"]')).toBeVisible();
  expect(settingsReads).toBe(0);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(375);
  await page.locator('.studio-rail').getByRole('button', { name: 'Cài đặt' }).click();
  await captureSettings(page, 'studio', 'vi');
  const studioName = body.getByLabel(/^Tên studio/);
  await studioName.fill(longStudioName);
  await page.getByLabel('Ngôn ngữ', { exact: true }).click();
  await page.getByRole('option', { name: 'English' }).click();
  const username = body.getByRole('textbox', { name: /^Studio username/ });
  const save = body.getByRole('button', { name: 'Save changes', exact: true });
  const publicProfile = body.getByRole('link', { name: 'Preview public profile' });
  await expect(body.getByLabel(/^Studio name/)).toHaveValue(longStudioName);
  await username.fill('_invalid');
  await expect(username).toHaveAttribute('aria-invalid', 'true');
  await expect(save).toBeDisabled();
  await username.fill('Already_Taken');
  await expect(body.getByText('That username is already taken.')).toBeVisible();
  await expect(save).toBeDisabled();
  expect(writes).toHaveLength(0);
  await username.fill('Race_Lost');
  await expect(body.getByText('This studio username is available.')).toBeVisible();
  await save.click();
  await expect(username).toHaveAttribute('aria-invalid', 'true');
  await expect(username).toHaveValue('Race_Lost');
  await expect(body.getByLabel(/^Studio name/)).toHaveValue(longStudioName);
  await expect(publicProfile).toHaveAttribute('href', '/providers/studio/amber');
  await expect(page.locator('.studio-identity')).toContainText('Amber');
  expect(info.name).toBe('Amber');
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({
    path: '.artifacts/settings-studio-username-conflict.png',
    fullPage: true,
  });
  await username.fill(longUsername.toUpperCase());
  await expect(body.getByText('This studio username is available.')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(375);
  await save.click();
  await expect(body.locator('.notice.success')).toHaveText('Saved');
  expect(writes).toEqual(
    ['race_lost', longUsername].map((userName) => ({
      name: longStudioName,
      userName,
      description: 'Portraits',
      city: 'Hà Nội',
      district: '',
      address: '1 Test',
      contactEmail: null,
      genres: ['portrait'],
    })),
  );
  await expect(username).toHaveValue(longUsername);
  await expect(save).toBeDisabled();
  await expect(page.locator('.studio-identity')).toContainText(longStudioName);
  await expect(publicProfile).toHaveAttribute('href', '/providers/studio/' + longUsername);
  await expect(page).toHaveURL(base + '?tab=settings');
  const availability = body.getByRole('checkbox', { name: 'Public availability' });
  await availability.click();
  await expect.poll(() => availabilityPublic).toBe(true);
  await expect(availability).toBeChecked();
  await captureSettings(page, 'studio', 'en');
  // mockSession initializes Vietnamese on every document load.
  await page.reload();
  await expect(body.getByLabel(/^Tên studio/)).toHaveValue(longStudioName);
  await expect(body.getByLabel(/^Tên người dùng của studio/)).toHaveValue(longUsername);
  info.role = 'photographer';
  await page.reload();
  await expect(body.getByLabel(/^Tên người dùng của studio/)).toHaveCount(0);
  await expect(body.getByRole('checkbox')).toHaveCount(0);
  await expect(body.locator('input[type=file]')).toHaveCount(0);
  await expect(body.getByText('@' + longUsername, { exact: true })).toBeVisible();
  await expect(body.getByRole('link', { name: 'Xem trang công khai' })).toHaveAttribute(
    'href',
    '/providers/studio/' + longUsername,
  );
  await expect(page).toHaveURL(base + '?tab=settings');
  await page.screenshot({
    path: '.artifacts/settings-studio-member-vi-375-dark.png',
    fullPage: true,
  });
});

test('personal settings group the profile and avatar, security, and language', async ({ page }) => {
  await mockSession(page, actor);
  const profile = {
    id: actor,
    displayName: 'Nguyễn Minh Ánh Sáng — Chân dung và Nhiếp ảnh Sáng tạo',
    userName: 'anh_sang_creative_photography',
    roles: ['client', 'photographer'],
    avatarPath: null as string | null,
  };
  let avatarWrites = 0;
  await page.route('**/storage/v1/object/public/avatars/**', (route) =>
    route.fulfill({ path: 'apps/web/src/assets/genres/portrait.webp', contentType: 'image/webp' }),
  );
  await page.route('**/v1/**', (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (!pathname.startsWith('/v1/')) return route.fallback();
    let data: unknown = [];
    if (pathname === '/v1/me') {
      expect(route.request().method()).toBe('GET');
      data = profile;
    }
    if (pathname === '/v1/photographers/me')
      data = { bio: 'Editorial and portrait photography.', city: 'Hà Nội', genres: ['portrait'] };
    if (pathname === '/v1/uploads') {
      expect(searchParams.get('bucket')).toBe('avatars');
      data = { storagePath: `${actor}/avatar.webp` };
    }
    if (pathname === '/v1/me/avatar') {
      avatarWrites++;
      expect(route.request().postDataJSON()).toEqual({ avatarPath: `${actor}/avatar.webp` });
      profile.avatarPath = `${actor}/avatar.webp`;
      data = profile;
    }
    return route.fulfill({ json: { data } });
  });
  await page.goto('/settings');
  const settings = page.locator('.personal-settings');
  const account = settings.locator('.settings-profile-panel');
  await expect(account.getByRole('textbox', { name: /^Tên hiển thị/ })).toHaveValue(
    profile.displayName,
  );
  await expect(account.getByRole('textbox', { name: /^Tên người dùng/ })).toHaveValue(
    profile.userName,
  );
  await expect(account.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
  await expect(settings.locator('.settings-avatar-card')).toHaveCount(0);
  const password = settings.getByRole('button', { name: 'Đổi mật khẩu' });
  await password.click();
  await expect(settings.getByLabel(/^Mật khẩu hiện tại/)).toBeVisible();
  await settings.getByRole('button', { name: 'Hủy', exact: true }).click();
  await expect(password).toBeFocused();
  await account.getByRole('button', { name: 'Đổi ảnh đại diện' }).click();
  const chooser = page.waitForEvent('filechooser');
  await account.getByRole('button', { name: 'Chọn ảnh đại diện' }).click();
  await (await chooser).setFiles('apps/web/src/assets/genres/portrait.webp');
  const crop = page.getByRole('dialog');
  await expect(crop.getByLabel('Thu phóng')).toBeEnabled();
  await crop.getByLabel('Thu phóng').press('ArrowRight');
  await crop.getByRole('button', { name: 'Dùng ảnh này' }).click();
  await expect(crop).toHaveCount(0);
  await expect.poll(() => avatarWrites, { timeout: 15000 }).toBe(1);
  await expect(account.locator('.settings-avatar img')).toHaveAttribute('src', /avatar\.webp$/);
  await captureSettings(page, 'personal', 'vi');
  await settings
    .locator('.settings-language-panel')
    .getByLabel('Ngôn ngữ', { exact: true })
    .click();
  await page.getByRole('option', { name: 'English', exact: true }).click();
  await expect(account.getByRole('textbox', { name: /^Display name/ })).toHaveValue(
    profile.displayName,
  );
  await captureSettings(page, 'personal', 'en');
});
