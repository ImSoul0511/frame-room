import { test, expect, type Page } from '@playwright/test';
import { expectReadableText } from './text-contrast';

test.use({ timezoneId: 'America/New_York' });

const fixedNow = new Date('2030-12-06T17:30:00Z');
const userId = '11111111-1111-4111-8111-111111111111';
const studioId = '22222222-2222-4222-8222-222222222222';
const resourceId = '33333333-3333-4333-8333-333333333333';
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
const excluded = ['cancelled', 'rejected'].map((status) => ({
  ...confirmed[0],
  id: status,
  status,
  serviceName: `Hidden ${status}`,
}));

const pending = {
  ...confirmed[0],
  id: 'pending',
  status: 'pending',
  scheduledStart: '2030-12-07T04:00:00Z',
  scheduledEnd: '2030-12-07T05:00:00Z',
  serviceName: 'Request awaiting confirmation',
};
const proofing = {
  ...confirmed[0],
  id: 'proofing',
  status: 'proofing',
  scheduledStart: '2030-12-09T04:00:00Z',
  scheduledEnd: '2030-12-09T05:00:00Z',
  serviceName: 'Shoot now in proofing',
};

async function prepare(
  page: Page,
  bookings = [...confirmed, pending, proofing, ...excluded],
  language = 'vi',
  studio: false | 'manager' | 'photographer' = false,
) {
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
  const studioBlocks = [
    {
      id: 'studio-block',
      bookingId: null,
      label: 'Room maintenance',
      startsAt: '2030-12-06T23:00:00Z',
      endsAt: '2030-12-07T00:00:00Z',
    },
  ];
  const studioMonths: (string | null)[] = [];
  const createdBlocks: Record<string, string>[] = [];
  await page.route('**/v1/**', (route) => {
    const { pathname: path, searchParams } = new URL(route.request().url());
    const reply = (data: unknown) => route.fulfill({ json: { data } });
    if (studio && path === '/v1/me/studios') {
      return reply([
        {
          id: studioId,
          name: 'Daylight Studio',
          city: 'Hanoi',
          address: '18 Studio Lane',
          description: 'Portrait studio',
          contactEmail: 'studio@example.test',
          genres: ['portrait'],
          role: studio,
        },
      ]);
    }
    if (studio && path === `/v1/studios/${studioId}/dashboard`) {
      return reply({
        stats: { bookings: 1, completed: 0, completedValue: '0' },
        upcoming: [proofing],
      });
    }
    if (studio && path === `/v1/studios/${studioId}/schedule`) {
      const monthStart = searchParams.get('from');
      studioMonths.push(monthStart);
      return reply(
        monthStart === '2030-11-30T17:00:00.000Z'
          ? { bookings: [confirmed[1]], blocks: studio === 'manager' ? studioBlocks : [] }
          : { bookings: [], blocks: [] },
      );
    }
    if (studio && path === `/v1/studios/${studioId}/resources`) {
      return reply([{ id: resourceId, name: 'Main room', isActive: true }]);
    }
    if (studio && path === '/v1/me/schedule/blocks') {
      const body = route.request().postDataJSON();
      createdBlocks.push(body);
      const block = { ...body, id: 'new-block', bookingId: null };
      studioBlocks.push(block);
      return reply(block);
    }
    const data =
      path === '/v1/me'
        ? {
            id: userId,
            displayName: 'Calendar Check',
            userName: 'calendar',
            roles: studio === 'manager' ? ['studio_manager', 'photographer'] : ['photographer'],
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
    return reply(data);
  });
  await page.goto(studio ? `/studio/${studioId}` : '/bookings');
  return { studioMonths, createdBlocks };
}

test('the month marks occupied dates in purple and opens a timeline only on selection', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await prepare(page);
  const cards = page.locator('.booking-card');
  await expect(cards).toHaveCount(5);
  await expect(cards.locator('h2')).toHaveText([
    'Chụp qua nửa đêm',
    'Chụp buổi sáng',
    pending.serviceName,
    'Chụp buổi tối',
    proofing.serviceName,
  ]);
  await expect(cards.first()).toContainText('Khách hàng: Khách chụp đêm');
  await expect(cards.first().locator('time').first()).toHaveText('23:00 6 thg 12, 2030');
  await expect(cards.first().locator('time').last()).toHaveText('01:00 7 thg 12, 2030');
  await expect(page.locator('.booking-list .status-pending')).toHaveCount(1);
  for (const status of excluded)
    await expect(page.getByText(status.serviceName, { exact: true })).toHaveCount(0);
  await expect(cards.first()).toHaveAttribute('href', '/bookings/overnight');
  await cards.first().focus();
  await expect(cards.first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cards.nth(1)).toBeFocused();

  const days = page.locator('.calendar-day');
  const seventh = days.nth(6);
  const lavender = 'rgb(230, 227, 239)';
  const lavenderAccent = 'rgb(141, 131, 170)';
  const timeline = page.locator('.agenda-timeline');
  await expect(timeline).toHaveCount(0);
  await expect(seventh).toHaveAttribute('aria-current', 'date');
  await expect(seventh).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.month-calendar .is-occupied')).toHaveCount(3);
  await expect(days.nth(5)).toHaveCSS('background-color', lavender);
  await expect(seventh).toHaveCSS('background-color', lavender);
  await expect(seventh).toHaveCSS('color', 'rgb(53, 69, 104)');
  await expect(days.nth(7)).not.toHaveCSS('background-color', lavender);
  await expect(days.nth(8)).toHaveCSS('background-color', lavender);
  await expect(seventh).toHaveText('7');
  await seventh.click();
  await expect(seventh).toHaveAttribute('aria-pressed', 'true');
  await expect(timeline).toHaveCSS('height', '4px');
  await expect(page.locator('.agenda-timeline-hours span')).toHaveText([
    '00:00',
    '06:00',
    '12:00',
    '18:00',
    '24:00',
  ]);
  const segments = timeline.locator('.agenda-timeline-range');
  await expect(segments).toHaveCount(5);
  for (const segment of await segments.all())
    await expect(segment).toHaveCSS('background-color', lavenderAccent);
  await expect(segments.nth(1)).toHaveAttribute('title', 'Chuẩn bị thiết bị');
  await expect(page.locator('.agenda-event strong')).toHaveText([
    'Chụp qua nửa đêm',
    'Chuẩn bị thiết bị',
    'Chụp buổi sáng',
    pending.serviceName,
    'Chụp buổi tối',
  ]);
  await days.nth(5).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.agenda-shoot')).toHaveCount(1);
  await expect(page.locator('.agenda-shoot time')).toHaveCount(2);
  await expect(segments).toHaveCount(1);
  await expect(page.locator('.calendar-agenda h3')).toContainText('2030');
  await page.getByRole('button', { name: 'Tháng sau', exact: true }).click();
  await expect(page.locator('#calendar-title')).toContainText('2031');
  await expect(timeline).toHaveCount(0);
  await page.getByRole('button', { name: 'Hôm nay', exact: true }).click();
  await expect(page.locator('.calendar-day[aria-current="date"]')).toHaveText('7');
  await expect(timeline).toHaveCount(0);
  await seventh.click();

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

test('booking statuses and calendar form fields are readable in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await prepare(page);
  await page.route('**/v1/bookings/pending/workspace?view=brief', (route) =>
    route.fulfill({
      json: {
        data: {
          booking: { ...pending, totalPrice: 600_000 },
          project: { title: pending.serviceName },
          isClient: true,
          briefs: [],
        },
      },
    }),
  );
  const badges = page.locator('.booking-list .status');
  await expect(badges.filter({ hasText: 'Chờ xác nhận' })).toBeVisible();

  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.locator('.theme-switcher').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (const badge of await badges.all()) await expectReadableText(badge);
    const date = page.locator('.calendar-day[aria-current="date"]');
    await date.click();
    await expectReadableText(date);
    await page.getByRole('button', { name: 'Thêm khoảng bận' }).click();
    const dialog = page.getByRole('dialog');
    await expectReadableText(dialog.locator('input[type="datetime-local"]').first());
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await date.click();
  }

  await page.locator('.booking-card[href="/bookings/pending"]').click();
  await expect(page).toHaveURL(/\/bookings\/pending$/);
  await expectReadableText(page.locator('.booking-section-heading .status-pending'));
});

test('cancelled and rejected bookings leave the list empty', async ({ page }) => {
  await prepare(page, excluded, 'en');
  await expect(page.locator('.booking-card')).toHaveCount(0);
  await expect(page.getByText('No booking requests or shoots yet.', { exact: true })).toBeVisible();
  const occupied = page.locator('.calendar-day.is-occupied');
  await expect(occupied).toHaveCount(1);
  await occupied.click();
  await expect(page.locator('.agenda-timeline-range')).toHaveCount(1);
  await expect(page.locator('.agenda-shoot')).toHaveCount(0);
  await occupied.click();
  await expect(page.locator('.agenda-timeline')).toHaveCount(0);
});

test('the studio overview shows its own monthly calendar and creates blocks in Vietnam time', async ({
  page,
}) => {
  const { studioMonths, createdBlocks } = await prepare(page, undefined, 'en', 'manager');
  const calendar = page.locator('.calendar-panel');
  await expect(calendar.getByText('Upcoming shoots')).toBeVisible();
  await expect(calendar.locator('.is-occupied')).toHaveCount(2);
  await expect(calendar.locator('.agenda-timeline')).toHaveCount(0);
  await calendar.locator('.calendar-day').nth(6).click();
  await expect(calendar.locator('.agenda-event strong')).toHaveText([
    'Chụp qua nửa đêm',
    'Room maintenance',
  ]);
  await expect(calendar.getByRole('link', { name: /Chụp qua nửa đêm/ })).toHaveAttribute(
    'href',
    `/studio/${studioId}/bookings/overnight`,
  );

  await calendar.getByRole('button', { name: 'Block time' }).click();
  const form = page.getByRole('dialog', { name: 'Unavailable times' });
  await form.getByLabel('Block label').fill('Lighting setup');
  await form.getByRole('combobox', { name: 'Rooms & equipment' }).click();
  await page.getByRole('option', { name: 'Main room' }).click();
  await form.getByRole('button', { name: 'Block time' }).click();
  await expect
    .poll(() => createdBlocks[0])
    .toEqual({
      startsAt: '2030-12-07T02:00:00.000Z',
      endsAt: '2030-12-07T03:00:00.000Z',
      label: 'Lighting setup',
      resourceId,
    });
  await expect(calendar.getByText('Lighting setup')).toBeVisible();

  await calendar.getByRole('button', { name: 'Next month' }).click();
  await expect.poll(() => studioMonths.at(-1)).toBe('2030-12-31T17:00:00.000Z');
  await expect(calendar.locator('.agenda-timeline')).toHaveCount(0);
  await expect(calendar.locator('.is-occupied')).toHaveCount(0);
});

test('a studio photographer sees studio information and their assignments in place', async ({
  page,
}) => {
  await prepare(page, undefined, 'en', 'photographer');
  const calendar = page.locator('.calendar-panel');
  await expect(calendar.getByText('Your assigned shoots')).toBeVisible();
  await expect(calendar.locator('.is-occupied')).toHaveCount(2);
  await calendar.locator('.calendar-day').nth(6).click();
  await expect(calendar.getByRole('link', { name: /Chụp qua nửa đêm/ })).toHaveAttribute(
    'href',
    `/studio/${studioId}/bookings/overnight`,
  );
  await expect(calendar.getByRole('button', { name: 'Block time' })).toHaveCount(0);
  await expect(calendar.getByRole('link', { name: 'Propose a different shoot time' })).toHaveCount(
    0,
  );
  await expect(page.locator('.stats-grid')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Leave studio' })).toHaveCount(0);
  await page.locator('.studio-rail').getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByLabel(/^Studio name/)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Studio information' })).toBeVisible();
  await expect(page.getByText('Portrait studio', { exact: true })).toBeVisible();
  await expect(page.getByText('18 Studio Lane, Hanoi')).toBeVisible();
  await expect(page.getByRole('link', { name: 'studio@example.test' })).toHaveAttribute(
    'href',
    'mailto:studio@example.test',
  );
  await expect(page.getByRole('link', { name: /Preview public profile/ })).toHaveAttribute(
    'href',
    `/providers/studio/${studioId}`,
  );
  await page.getByRole('button', { name: 'Leave studio' }).click();
  await expect(page.getByRole('dialog', { name: 'Leave studio' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Leave studio' })).toBeVisible();
});
