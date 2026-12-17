import { test, expect } from '@playwright/test';
import { mockSession } from './session-fixture';

const actor = '11111111-1111-4111-8111-111111111111';
const studio = '22222222-2222-4222-8222-222222222222';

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
  let changed = false;
  let settingsReads = 0;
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
    if (path === '/v1/studios/' + studio) {
      if (req.method() === 'PATCH') {
        expect(req.postDataJSON()).toEqual({
          name: 'Daybreak',
          description: 'Portraits',
          city: 'Hà Nội',
          district: '',
          address: '1 Test',
          contactEmail: null,
          genres: ['portrait'],
        });
        changed = true;
        Object.assign(info, req.postDataJSON());
      }
      data = info;
    }
    if (path.endsWith('/team')) data = [{ userId: actor, role: 'manager' }];
    if (path.endsWith('/dashboard'))
      data = { stats: { bookings: 27, completed: 11, completedValue: '4200000' } };
    if (path.endsWith('/availability-setting')) {
      settingsReads++;
      data = { availabilityPublic: false };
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
  await body.getByLabel(/^Tên studio/).fill('Daybreak');
  await page.getByLabel('Ngôn ngữ', { exact: true }).click();
  await page.getByRole('option', { name: 'English' }).click();
  await expect(body.getByLabel(/^Studio name/)).toHaveValue('Daybreak');
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(375);
  await body.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => changed).toBe(true);
  await expect(page.locator('.studio-identity')).toContainText('Daybreak');
  await expect(page).toHaveURL(base + '?tab=settings');
  // mockSession initializes Vietnamese on every document load.
  await page.reload();
  await expect(body.getByLabel(/^Tên studio/)).toHaveValue('Daybreak');
});
