import { expect, test } from '@playwright/test';
import { mockSession } from './session-fixture';

test('client onboarding submits the selected preferences and recovers from a taken username', async ({
  page,
}) => {
  const id = '11111111-1111-4111-8111-111111111111';
  await mockSession(page, id);
  let profile: unknown;
  const writes: unknown[] = [];
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'POST') writes.push([path, request.postDataJSON()]);
    if (path === '/v1/me/username-availability')
      return route.fulfill({ json: { data: { available: true } } });
    if (path !== '/v1/me' && path !== '/v1/me/onboarding')
      return route.fulfill({ json: { data: [] } });
    if (request.method() === 'POST') {
      if (writes.length === 1)
        return route.fulfill({
          status: 409,
          json: {
            error: { code: 'CONFLICT', message: 'Taken', details: [{ reason: 'user_name_taken' }] },
          },
        });
      profile = { ...request.postDataJSON(), id, roles: ['client'] };
    }
    if (!profile)
      return route.fulfill({
        status: 404,
        json: {
          error: {
            code: 'NOT_FOUND',
            message: 'Required',
            details: [{ reason: 'profile_required' }],
          },
        },
      });
    return route.fulfill({ json: { data: profile } });
  });
  await page.goto('/onboarding?next=%2Fprofile');
  const form = page.locator('.onboarding-page form');
  const name = form.locator('input[autocomplete="name"]');
  const username = form.locator('input[autocomplete="username"]');
  await name.fill('Lan');
  await expect(form.locator('input[autocomplete="username"]')).toHaveCount(1);
  await username.fill('Taken');
  await username.press('Enter');
  await expect(username).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveValue('Lan');
  await username.fill('Lan_123');
  await expect(form.getByText('Tên người dùng này có thể sử dụng.', { exact: true })).toBeVisible();
  await username.press('Enter');
  await expect(page).toHaveURL(/\/profile$/);
  expect(writes).toEqual([
    [
      '/v1/me/onboarding',
      {
        accountType: 'client',
        city: '',
        interestedGenres: [],
        userName: 'taken',
        displayName: 'Lan',
      },
    ],
    [
      '/v1/me/onboarding',
      {
        accountType: 'client',
        city: '',
        interestedGenres: [],
        userName: 'lan_123',
        displayName: 'Lan',
      },
    ],
  ]);
});

for (const [language, width, message] of [
  ['vi', 375, 'Tên người dùng phải có'],
  ['en', 1280, 'Username must be'],
] as const) {
  test(`signup identifies invalid usernames in ${language}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // The shared package watcher can trigger a Vite refresh while filling the form.
    await page.routeWebSocket('ws://localhost:5173/**', () => {});
    await page.addInitScript((lang) => localStorage.setItem('frameroom.language', lang), language);
    let submissions = 0;
    await page.route('**/auth/v1/signup**', (route) => {
      submissions++;
      return route.abort();
    });
    await page.goto('/auth?mode=signup');
    await page.locator('input[autocomplete="name"]').fill('Test User');
    const username = page.locator('input[autocomplete="username"]');
    await username.fill('_test');
    await page.locator('input[type="email"]').fill('test@example.com');
    const passwords = page.locator('input[type="password"]');
    await passwords.first().fill('Example123!');
    await passwords.last().fill('Example123!');
    await passwords.last().press('Enter');
    await expect(username).toBeFocused();
    await expect(username).toHaveAttribute('aria-invalid', 'true');
    const error = page.locator('form').getByText(message);
    await expect(error).toBeVisible();
    await username.fill('Test_user');
    await expect(username).not.toHaveAttribute('aria-invalid', 'true');
    await expect(error).toHaveCount(0);
    expect(submissions).toBe(0);
  });
}
