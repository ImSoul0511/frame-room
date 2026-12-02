import { test, expect, type Page } from '@playwright/test';

test.use({ timezoneId: 'America/New_York' });

const fixedNow = new Date('2030-12-06T17:30:00Z');
const userId = '11111111-1111-4111-8111-111111111111';
const confirmed = [
  {
    id: 'later',
    serviceName: 'Chụp buổi tối',
    clientName: 'Khách buổi tối',
    scheduledStart: '2030-12-07T12:00:00Z',
    scheduledEnd: '2030-12-07T17:00:00Z',
  },
  {
    id: 'overnight',
    serviceName: 'Chụp qua nửa đêm',
    clientName: 'Khách chụp đêm',
    scheduledStart: '2030-12-06T16:00:00Z',
    scheduledEnd: '2030-12-06T18:00:00Z',
  },
  {
    id: 'earlier',
    serviceName: 'Chụp buổi sáng',
    clientName: 'Khách buổi sáng',
    scheduledStart: '2030-12-07T01:00:00Z',
    scheduledEnd: '2030-12-07T03:00:00Z',
  },
].map((booking) => ({ ...booking, status: 'confirmed' }));
const excluded = [
  'pending',
  'cancelled',
  'rejected',
  'in_progress',
  'proofing',
  'delivered',
  'completed',
].map((status) => ({
  ...confirmed[0],
  id: status,
  status,
  serviceName: `Hidden ${status}`,
}));

async function prepare(page: Page, bookings = [...confirmed, ...excluded], language = 'vi') {
  const projectUrl = process.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
  test.skip(!projectUrl, 'Requires Auth configuration; all requests use isolated fixtures.');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(fixedNow);
  const now = Math.floor(fixedNow.getTime() / 1000);
  const user = {
    id: userId,
    email: 'calendar@example.test',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email' },
    user_metadata: { registration_role: 'photographer' },
    created_at: fixedNow.toISOString(),
    email_confirmed_at: fixedNow.toISOString(),
  };
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: userId, aud: 'authenticated', role: 'authenticated', exp: now + 3600, iat: now })}.isolated-signature`;
  await page.addInitScript(
    ({ key, session, language }) => {
      localStorage.setItem('frameroom.language', language);
      localStorage.setItem(key, JSON.stringify(session));
    },
    {
      language,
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
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const data =
      path === '/v1/me'
        ? {
            id: userId,
            displayName: 'Calendar Check',
            userName: 'calendar',
            roles: ['photographer'],
          }
        : path === '/v1/bookings'
          ? bookings
          : path === '/v1/me/schedule'
            ? [
                {
                  id: 'busy',
                  bookingId: null,
                  label: 'Chuẩn bị thiết bị',
                  startsAt: '2030-12-06T23:00:00Z',
                  endsAt: '2030-12-07T00:00:00Z',
                },
              ]
            : [];
    return route.fulfill({ json: { data } });
  });
  await page.goto('/bookings');
}

test('confirmed shoots have timeline numbers, client names and both time endpoints', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await prepare(page);
  const cards = page.locator('.booking-card');
  await expect(cards).toHaveCount(3);
  await expect(cards.locator('h2')).toHaveText([
    'Chụp qua nửa đêm',
    'Chụp buổi sáng',
    'Chụp buổi tối',
  ]);
  await expect(cards.locator('.booking-order')).toHaveText(['1', '2', '3']);
  await expect(cards.first()).toContainText('Khách hàng: Khách chụp đêm');
  await expect(cards.first().locator('time').first()).toHaveText('23:00 6 thg 12, 2030');
  await expect(cards.first().locator('time').last()).toHaveText('01:00 7 thg 12, 2030');
  await expect(page.locator('.booking-list .status, .calendar-agenda .status')).toHaveCount(0);
  for (const status of excluded)
    await expect(page.getByText(status.serviceName, { exact: true })).toHaveCount(0);
  await expect(cards.first()).toHaveAttribute('href', '/bookings/overnight');
  await cards.first().focus();
  await expect(cards.first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cards.nth(1)).toBeFocused();

  const days = page.locator('.calendar-day');
  const seventh = days.nth(6);
  await expect(seventh).toHaveAttribute('aria-pressed', 'true');
  await expect(seventh.locator('.shoot-marker')).toHaveText('3');
  await expect(days.nth(5).locator('.shoot-marker')).toHaveText('1');
  await expect(days.nth(7).locator('.shoot-marker')).toHaveCount(0);
  await expect(page.locator('.agenda-event strong')).toHaveText([
    'Chụp qua nửa đêm',
    'Chuẩn bị thiết bị',
    'Chụp buổi sáng',
    'Chụp buổi tối',
  ]);
  await expect(page.locator('.agenda-order')).toHaveText(['1', '2', '3']);
  await days.nth(5).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.agenda-shoot')).toHaveCount(1);
  await expect(page.locator('.agenda-shoot time')).toHaveCount(2);
  await expect(page.locator('.calendar-agenda h3')).toContainText('2030');
  await page.getByRole('button', { name: 'Tháng sau', exact: true }).click();
  await expect(page.locator('#calendar-title')).toContainText('2031');
  await page.getByRole('button', { name: 'Hôm nay', exact: true }).click();
  await expect(page.locator('.calendar-day[aria-pressed="true"] > span').first()).toHaveText('7');

  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(cards.first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.evaluate(() => {
      (document.activeElement as HTMLElement)?.blur();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    await page.screenshot({ path: `.artifacts/booking-timeline-${width}.png`, fullPage: true });
  }
  expect(errors).toEqual([]);
});

test('non-confirmed bookings produce the confirmed-only empty state', async ({ page }) => {
  await prepare(page, excluded, 'en');
  await expect(page.locator('.booking-card')).toHaveCount(0);
  await expect(page.getByText('No confirmed bookings yet.', { exact: true })).toBeVisible();
  await expect(page.locator('.calendar-day .shoot-marker')).toHaveCount(0);
  await expect(page.locator('.agenda-shoot')).toHaveCount(0);
});
