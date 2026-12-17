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
  await expect(team.getByText('Studio manager · Photographer')).toBeVisible();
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
  await expect(team.getByText(/Appoint another manager/)).toBeVisible();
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
