import { test, expect, type Locator, type Page } from '@playwright/test';

test.use({ timezoneId: 'America/New_York' });

async function typeTime(field: Locator, digits: string) {
  await field.focus();
  await field.press('Home');
  await field.pressSequentially(digits, { delay: 45 });
}

const userId = '11111111-1111-4111-8111-111111111111';
const providerId = '22222222-2222-4222-8222-222222222222';
const serviceId = '33333333-3333-4333-8333-333333333333';
const hourlyServiceId = '66666666-6666-4666-8666-666666666666';
const quoteId = '44444444-4444-4444-8444-444444444444';
const conversationId = '55555555-5555-4555-8555-555555555555';
const terms = {
  name: 'Two-hour shoot',
  description: 'A service with a fixed duration.',
  genre: 'portrait',
  durationMinutes: 120,
  deliveryDays: 3,
  price: 1500000,
  photoCount: 20,
  retouchedCount: 5,
  revisionLimit: 2,
  billingUnit: 'package',
  quantity: 1,
};
const bookingPath = `/bookings/new?providerType=photographer&providerId=${providerId}&service=${serviceId}`;

test('provider requests a revision of the exact proposed brief', async ({ page }, testInfo) => {
  await prepare(page, 'en');
  await page.clock.install();
  const bookingId = '88888888-8888-4888-8888-888888888888';
  const content = {
    title: 'Portrait',
    concept: 'Soft light',
    shotList: [],
    lighting: [],
    checklist: [],
    milestones: [],
    requirements: {
      genre: 'portrait',
      location: '',
      people: 1,
      photoCount: 20,
      retouchedCount: 5,
      revisionLimit: 2,
      budget: 1500000,
      crew: '',
      notes: '',
      referencePaths: [],
    },
  };
  let newerProposal = false;
  let closed = false;
  await page.route(`**/v1/bookings/${bookingId}/workspace*`, (route) =>
    route.fulfill({
      json: {
        data: {
          booking: {
            id: bookingId,
            status: 'pending',
            serviceName: 'Portrait',
            scheduledStart: '2040-01-01T03:00:00Z',
            scheduledEnd: '2040-01-01T05:00:00Z',
            totalPrice: 1500000,
            version: 1,
          },
          project: { title: 'Portrait', referencePaths: [] },
          isClient: false,
          isProvider: true,
          canManage: true,
          briefs: [
            {
              id: newerProposal ? hourlyServiceId : quoteId,
              version: newerProposal ? 2 : 1,
              status: closed ? 'closed' : 'open',
              revisionReason: closed ? 'Please clarify the location' : null,
              clientApproved: true,
              providerApproved: false,
              content,
            },
          ],
          proofing: { quota: 5, revisions: 2 },
          resources: [],
          photographers: [],
          images: [],
          selections: [],
          deliveries: [],
          photoFeedback: [],
          milestones: [],
          messages: [],
          decisions: [],
        },
      },
    }),
  );
  let sent: unknown;
  await page.route(`**/v1/bookings/${bookingId}/brief-versions/${quoteId}/revision`, (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ json: { data: {} } });
  });
  await page.goto(`/bookings/${bookingId}`);
  await page.getByRole('button', { name: 'Request a brief revision' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('brief-revision-request.png') });
  newerProposal = true;
  await page.clock.fastForward(31_000);
  await expect(page.locator('.booking-brief')).toContainText('Version 2');
  await dialog.getByLabel('Reason').fill('Please clarify the location');
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect.poll(() => sent).toEqual({ reason: 'Please clarify the location' });
  closed = true;
  await page.clock.fastForward(31_000);
  await expect(page.locator('.booking-brief')).toContainText('Please clarify the location');
});

async function prepare(page: Page, language = 'vi') {
  const projectUrl = process.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
  test.skip(!projectUrl, 'Requires Auth configuration; all requests use isolated fixtures.');
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: userId,
    email: 'booking@example.test',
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
  const submissions: Record<string, unknown>[] = [];
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/v1/booking-requests') {
      submissions.push(route.request().postDataJSON());
      // Keep the form open after recording the payload; no real booking is created.
      return route.fulfill({ status: 503, json: {} });
    }
    const data =
      path === '/v1/me'
        ? { id: userId, displayName: 'Booking Check', userName: 'booking', roles: ['client'] }
        : path === `/v1/photographers/${providerId}`
          ? {
              provider: { id: providerId, displayName: 'Booking Photographer' },
              services: [
                { ...terms, id: serviceId },
                { ...terms, id: hourlyServiceId, billingUnit: 'hour', durationMinutes: 60 },
              ],
            }
          : path === `/v1/conversations/${conversationId}/quotes`
            ? [
                {
                  id: quoteId,
                  bookingId: null,
                  version: 1,
                  terms: { ...terms, billingUnit: 'hour', durationMinutes: 60, quantity: 3 },
                },
              ]
            : [];
    return route.fulfill({ json: { data } });
  });
  return submissions;
}

test('project displays the roster while booking still enforces team eligibility', async ({
  page,
}) => {
  const submissions = await prepare(page, 'en');
  const projectId = '77777777-7777-4777-8777-777777777777';
  const other = '88888888-8888-4888-8888-888888888888';
  const booking = '99999999-9999-4999-8999-999999999999';
  const roster = [
    { providerId, providerType: 'photographer', name: 'Lan', available: true },
    { providerId: other, providerType: 'photographer', name: 'Minh', available: true },
  ];
  const history = [
    {
      ...roster[1],
      id: booking,
      status: 'completed',
      scheduledStart: '2026-05-10T00:00:00Z',
      serviceName: 'Portraits',
    },
  ];
  const project = {
    id: projectId,
    ownerId: userId,
    title: 'City light',
    idea: 'Afternoon',
    roster,
    projectBookings: history,
    rosterLockedAt: '2026-03-01T00:00:00Z',
    referencePaths: [],
    bookingId: booking,
    bookingStatus: 'completed',
    canAccessBooking: true,
    pendingPhotographers: 0,
  };
  await page.route('**/v1/creative-projects/' + projectId, (route) =>
    route.fulfill({ json: { data: project } }),
  );
  await page.route('**/v1/creative-projects', (route) =>
    route.fulfill({ json: { data: [project] } }),
  );
  await page.route('**/v1/bookings/' + booking + '/workspace*', (route) =>
    route.fulfill({
      json: {
        data: {
          booking: {
            id: booking,
            projectId,
            status: 'completed',
            serviceName: 'Portraits',
            scheduledStart: history[0].scheduledStart,
            scheduledEnd: '2026-05-10T02:00:00Z',
            totalPrice: 1000,
          },
          isClient: true,
          project,
          briefs: [],
          photographers: [],
          resources: [],
          images: [],
          deliveries: [],
          selections: [],
          proofing: { quota: 2, revisions: 1 },
        },
      },
    }),
  );
  await page.addInitScript(() =>
    localStorage.setItem('frameroom.theme', location.hash === '#light' ? 'light' : 'dark'),
  );
  for (const theme of ['light', 'dark'])
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 820 });
      await page.goto('/projects/' + projectId + '?viewport=' + width + '#' + theme);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const panel = page.locator('.project-heading');
      await expect(panel).toBeVisible();
      await expect(page.locator('.project-roster')).toBeVisible();
      await expect(page.getByText('Team locked', { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await panel.screenshot({ path: '.artifacts/prj03-' + theme + '-' + width + '.png' });
    }
  await page.goto(
    '/bookings/new?' +
      new URLSearchParams({ project: projectId, providerType: 'photographer', providerId }),
  );
  await page.getByRole('link', { name: /Two-hour shoot.*Package/ }).click();
  await typeTime(page.getByLabel('Starts', { exact: true }), '010120400900');
  const send = page.getByRole('button', { name: 'Send booking invitation' });
  await send.click();
  await expect.poll(() => submissions.length).toBe(1);
  expect(submissions[0].projectId).toBe(projectId);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  history.push({ ...history[0], ...roster[0], id: quoteId });
  await page.reload();
  await expect(page.getByText(/already has a booking/)).toBeVisible();
  await expect(send).toBeDisabled();
  await expect(page.getByRole('link', { name: 'View booking' })).toHaveAttribute(
    'href',
    '/projects/' + projectId + '?booking=' + quoteId,
  );
  history.pop();
  project.roster = [roster[1]];
  await page.reload();
  await expect(page.getByText(/outside the locked team/)).toBeVisible();
  await expect(send).toBeDisabled();
  project.rosterLockedAt = '';
  project.pendingPhotographers = 1;
  await page.reload();
  await expect(page.getByText(/Wait for pending photographers/)).toBeVisible();
  await expect(send).toBeDisabled();
});
test('missing dates show required markers, inline errors and a focused summary', async ({
  page,
}) => {
  const submissions = await prepare(page);
  await page.goto(bookingPath);
  const start = page.getByLabel('Bắt đầu', { exact: true });
  const end = page.getByLabel(/^Kết thúc/);
  await expect(start).toHaveAttribute('required', '');
  await expect(end).not.toBeEditable();
  await expect(page.locator('.required-marker')).toHaveCount(2);
  await expect(page.locator('.required-marker').first()).toHaveCSS('color', 'rgb(180, 35, 24)');
  await expect(page.locator('.fr-required-field')).toHaveCount(1);
  expect(
    await page
      .locator('.fr-required-field label')
      .first()
      .evaluate((label) => getComputedStyle(label, '::after').content),
  ).toBe('" *"');
  await page.getByRole('button', { name: 'Gửi lời mời đặt lịch', exact: true }).click();
  await expect(start).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.native-field').filter({ has: start }).getByRole('alert')).toHaveText(
    'Vui lòng chọn ngày và giờ bắt đầu.',
  );
  await expect(page.locator('.notice.error[tabindex="-1"]')).toBeFocused();
  expect(submissions).toHaveLength(0);
});

test('package duration fixes the end across midnight regardless of quantity', async ({ page }) => {
  const submissions = await prepare(page);
  await page.goto(bookingPath);
  await page.getByLabel(/^Tên dự án/).fill('Chụp qua nửa đêm');
  await page.getByLabel(/^Ý tưởng/).fill('Chụp chân dung với ánh sáng tự nhiên.');
  const start = page.getByLabel('Bắt đầu', { exact: true });
  const end = page.getByLabel(/^Kết thúc/);
  await typeTime(start, '311220402330');
  await expect(end).toHaveValue('01/01/2041 01:30');
  await expect(page.getByLabel('Hạn bàn giao', { exact: true })).toHaveCount(0);
  const deadline = page.locator('p').filter({ hasText: 'Hạn bàn giao' }).locator('time');
  await expect(deadline).toHaveAttribute('datetime', '2041-01-03T18:30:00.000Z');
  await expect(end).not.toBeEditable();
  await page.getByRole('spinbutton', { name: 'Số lượng' }).fill('2');
  await expect(end).toHaveValue('01/01/2041 01:30');
  await typeTime(start, '311220402345');
  await expect(end).toHaveValue('01/01/2041 01:45');
  await start.blur();
  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const [fields, summary] = await page
      .locator('.booking-request-form > :is(section,aside)')
      .evaluateAll((panels) => panels.map((panel) => panel.getBoundingClientRect().toJSON()));
    if (width === 1280) expect(summary.left).toBeGreaterThan(fields.right);
    else expect(summary.top).toBeGreaterThan(fields.bottom);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({ path: `.artifacts/recovery-booking-${width}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Gửi lời mời đặt lịch', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Chốt đội ngũ dự án?' });
  await expect(dialog).toBeVisible();
  await dialog.screenshot({ path: '.artifacts/recovery-lock.png' });
  const heights = await dialog
    .locator('.team-lock-actions button')
    .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
  expect(heights[0]).toEqual(heights[1]);
  expect(submissions).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Quay lại' }).click();
  await expect(start).toHaveValue('31/12/2040 23:45');
  await page.getByRole('button', { name: 'Gửi lời mời đặt lịch' }).click();
  await dialog.getByRole('button', { name: 'Chốt và tạo yêu cầu đặt chụp' }).click();
  await expect.poll(() => submissions.length).toBe(1);
  expect(submissions[0]).toMatchObject({
    serviceId,
    quantity: 2,
    scheduledStart: '2040-12-31T16:45:00.000Z',
    scheduledEnd: '2040-12-31T18:45:00.000Z',
  });
  expect(submissions[0]).not.toHaveProperty('brief.requirements.deliveryDueAt');
});

test('booking requests show uploaded reference images directly in the form', async ({ page }) => {
  await prepare(page);
  const storagePath = `${userId}/reference.webp`;
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVp0AAAAASUVORK5CYII=',
    'base64',
  );
  await page.route('**/v1/uploads?bucket=brief-references', (route) =>
    route.fulfill({ json: { data: { storagePath, mimeType: 'image/webp' } } }),
  );
  await page.route(`**/storage/v1/object/**/brief-references/${storagePath}`, (route) =>
    route.fulfill({ contentType: 'image/png', body: image }),
  );
  await page.goto(bookingPath);
  await page.getByLabel('Thêm ảnh', { exact: true }).setInputFiles({
    name: 'reference.png',
    mimeType: 'image/png',
    buffer: image,
  });
  const references = page.locator('.reference-images');
  await references.scrollIntoViewIfNeeded();
  const preview = references.getByRole('img', { name: 'Ảnh tham khảo 1' });
  await expect(preview).toBeVisible();
  await expect(preview).toHaveJSProperty('naturalWidth', 1);
  await references.getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(preview).toHaveCount(0);
});

test('sent invitations can be edited and withdrawn only while pending', async ({ page }) => {
  await prepare(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => localStorage.setItem('frameroom.theme', 'dark'));
  const projectId = '77777777-7777-4777-8777-777777777777';
  const bookingId = '88888888-8888-4888-8888-888888888888';
  const project = {
    id: projectId,
    ownerId: userId,
    title: 'Bộ ảnh mùa đông',
    bookingId: serviceId,
    rosterLockedAt: '2026-03-01T00:00:00Z',
    canAccessBooking: true,
    referencePaths: [],
  };
  const booking = {
    id: bookingId,
    projectId,
    clientId: userId,
    serviceName: terms.name,
    status: 'pending',
    scheduledStart: '2040-01-01T03:00:00Z',
    scheduledEnd: '2040-01-01T05:00:00Z',
    totalPrice: terms.price,
    version: 1,
  };
  let content = {
    title: project.title,
    concept: 'Ánh sáng tự nhiên',
    shotList: [],
    lighting: [],
    checklist: [],
    milestones: [],
    requirements: {
      genre: 'portrait',
      people: 1,
      photoCount: 20,
      retouchedCount: 5,
      revisionLimit: 2,
      budget: terms.price,
      notes: '',
      referencePaths: [],
      scheduledStart: booking.scheduledStart,
      scheduledEnd: booking.scheduledEnd,
    },
  };
  const detail = () => ({
    ...project,
    projectBookings: [
      {
        id: serviceId,
        providerId: hourlyServiceId,
        providerType: 'photographer',
        name: 'Lan',
        serviceName: 'Other shoot',
        scheduledStart: booking.scheduledStart,
        status: 'confirmed',
      },
      {
        id: booking.id,
        providerId,
        providerType: 'photographer',
        name: 'Minh',
        serviceName: terms.name,
        scheduledStart: booking.scheduledStart,
        status: booking.status,
      },
    ],
  });
  await page.route('**/v1/creative-projects', (route) =>
    route.fulfill({ json: { data: [detail()] } }),
  );
  await page.route(`**/v1/creative-projects/${projectId}`, (route) =>
    route.fulfill({ json: { data: detail() } }),
  );
  await page.route(`**/v1/bookings/${bookingId}/workspace?view=brief`, (route) =>
    route.fulfill({
      json: {
        data: {
          booking,
          project,
          isClient: true,
          briefs: [{ id: quoteId, version: 1, status: 'open', clientApproved: true, content }],
          proofing: { quota: 5, revisions: 2 },
        },
      },
    }),
  );
  await page.route(`**/v1/bookings/${bookingId}/brief-versions`, (route) => {
    content = route.request().postDataJSON();
    booking.scheduledStart = content.requirements.scheduledStart;
    booking.scheduledEnd = content.requirements.scheduledEnd;
    booking.version++;
    return route.fulfill({ json: { data: { id: quoteId, version: 2, content } } });
  });
  const decisions: unknown[] = [];
  await page.route(`**/v1/bookings/${bookingId}/transitions`, (route) => {
    decisions.push(route.request().postDataJSON());
    booking.status = 'cancelled';
    return route.fulfill({ json: { data: booking } });
  });
  await page.goto('/projects');
  const sent = page.getByRole('region', { name: 'Lời mời đã gửi' });
  await expect(sent).toContainText('Minh');
  await expect(sent).toContainText(terms.name);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await sent.getByRole('link', { name: 'Chỉnh lời mời' }).click();
  const dialog = page.getByRole('dialog');
  await typeTime(dialog.getByLabel('Bắt đầu', { exact: true }), '010120401100');
  await expect(dialog.getByLabel(/^Kết thúc/)).toHaveValue('01/01/2040 13:00');
  await dialog.getByLabel('Yêu cầu bàn giao').fill('Ảnh màu');
  await dialog.getByRole('button', { name: 'Cập nhật lời mời' }).click();
  await expect(dialog).toHaveCount(0);
  expect(content.requirements).toMatchObject({
    scheduledStart: '2040-01-01T04:00:00.000Z',
    notes: 'Ảnh màu',
    photoCount: 20,
  });
  await expect(page.locator('.booking-brief')).toContainText('Ảnh màu');
  await page.getByRole('button', { name: 'Chỉnh lời mời' }).click();
  await expect(dialog.getByLabel('Yêu cầu bàn giao')).toHaveValue('Ảnh màu');
  expect(new URL(page.url()).searchParams.get('booking')).toBe(bookingId);
  await page.goto('/projects');
  await sent.getByRole('link', { name: 'Thu hồi lời mời' }).click();
  await expect(dialog).toBeVisible();
  expect(decisions).toHaveLength(0);
  await dialog.getByLabel('Lý do').fill('Đổi kế hoạch');
  await dialog.getByRole('button', { name: 'Thu hồi lời mời' }).click();
  await expect
    .poll(() => decisions)
    .toEqual([{ to: 'cancelled', version: 2, reason: 'Đổi kế hoạch' }]);
  await expect(page.locator('.project-heading .status-cancelled')).toBeVisible();
  await page.goto('/projects');
  await expect(page.locator('.project-list-link')).toContainText(project.title);
  await expect(sent).toHaveCount(0);
  booking.status = 'confirmed';
  await page.goto(`/projects/${projectId}?invitation=withdraw&booking=${bookingId}`);
  await expect(page.locator('.project-heading .status-confirmed')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Thu hồi lời mời' })).toHaveCount(0);
});

test('sending an invitation opens its project with a pending booking', async ({ page }) => {
  await prepare(page);
  const projectId = '77777777-7777-4777-8777-777777777777';
  const bookingId = '88888888-8888-4888-8888-888888888888';
  const project = { id: projectId, ownerId: userId, title: 'Bộ ảnh mùa đông', bookingId };
  await page.route(`**/v1/creative-projects/${projectId}`, (route) =>
    route.fulfill({ json: { data: project } }),
  );
  await page.route(`**/v1/bookings/${bookingId}/workspace?view=brief`, (route) =>
    route.fulfill({
      json: {
        data: {
          project: { ...project, referencePaths: [] },
          booking: {
            id: bookingId,
            projectId,
            serviceName: terms.name,
            status: 'pending',
            scheduledStart: '2040-01-01T03:00:00Z',
            scheduledEnd: '2040-01-01T05:00:00Z',
            totalPrice: terms.price,
            version: 1,
          },
          isClient: true,
          briefs: [
            {
              id: quoteId,
              clientApproved: true,
              providerApproved: false,
              content: {
                concept: 'Ánh sáng tự nhiên',
                shotList: [],
                lighting: [],
                checklist: [],
                milestones: [],
              },
            },
          ],
        },
      },
    }),
  );
  await page.route('**/v1/booking-requests', (route) =>
    route.fulfill({ json: { data: { id: bookingId, projectId } } }),
  );
  await page.goto(bookingPath);
  await page.getByLabel(/^Tên dự án/).fill(project.title);
  await page.getByLabel(/^Ý tưởng/).fill('Ánh sáng tự nhiên');
  await typeTime(page.getByLabel('Bắt đầu', { exact: true }), '010120401000');
  await page.reload();
  await expect(page.getByLabel(/^Tên dự án/)).toHaveValue(project.title);
  await expect(page.getByLabel(/^Ý tưởng/)).toHaveValue('Ánh sáng tự nhiên');
  await expect(page.getByLabel('Bắt đầu', { exact: true })).toHaveValue('01/01/2040 10:00');
  await page.getByRole('button', { name: 'Gửi lời mời đặt lịch' }).click();
  await page.getByRole('button', { name: 'Chốt và tạo yêu cầu đặt chụp' }).click();
  await expect(page).toHaveURL(`/projects/${projectId}?tab=details`);
  await expect(page.getByRole('tab', { name: 'Thông tin dự án', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.locator('.project-heading .status')).toHaveText('Chờ xác nhận');
  await expect(page.getByText('Đã gửi lời mời. Đang chờ nhiếp ảnh gia xác nhận.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nhắn tin', exact: true })).toHaveCount(0);
  await expect(
    page.getByText('Bạn có thể nhắn tin trong dự án sau khi lịch chụp được xác nhận.'),
  ).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tin nhắn', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xác nhận lịch', exact: true })).toHaveCount(0);
});

test('hourly quotes use the quoted quantity and slot links only select the start', async ({
  page,
}) => {
  const submissions = await prepare(page, 'en');
  await page.goto(`/bookings/new?conversation=${conversationId}&quote=${quoteId}`);
  await page.getByLabel(/^Project name/).fill('Quote booking');
  await page.getByLabel(/^Concept/).fill('A natural-light portrait session.');
  const start = page.getByLabel('Starts', { exact: true });
  const end = page.getByLabel(/^Ends/);
  const submit = page.getByRole('button', { name: 'Send booking invitation', exact: true });
  await typeTime(start, '010120401000');
  await expect(end).toHaveValue('01/01/2040 13:00');
  await expect(end).not.toBeEditable();
  await typeTime(start, '010120001000');
  await submit.click();
  await expect(page.locator('.native-field').filter({ has: start }).getByRole('alert')).toHaveText(
    'Choose a start time in the future.',
  );
  expect(submissions).toHaveLength(0);
  await typeTime(start, '010120401000');
  await submit.click();
  await page.getByRole('button', { name: 'Lock team and create booking' }).click();
  await expect.poll(() => submissions.length).toBe(1);
  expect(submissions[0]).toMatchObject({ quoteId, scheduledEnd: '2040-01-01T06:00:00.000Z' });

  await page.goto(`${bookingPath}&start=2040-01-01T08:00&end=2040-01-01T11:00`);
  await expect(page.getByLabel('Starts', { exact: true })).toHaveValue('01/01/2040 08:00');
  await expect(page.getByLabel(/^Ends/)).toHaveValue('01/01/2040 10:00');
});

test('hourly bookings update the end and deadline when the quantity changes', async ({ page }) => {
  await prepare(page, 'en');
  await page.goto(bookingPath.replace(serviceId, hourlyServiceId));
  await typeTime(page.getByLabel('Starts', { exact: true }), '010120401000');
  const end = page.getByLabel(/^Ends/);
  await expect(end).toHaveValue('01/01/2040 11:00');
  await page.getByRole('spinbutton', { name: 'Quantity' }).fill('3');
  await expect(end).not.toBeEditable();
  await expect(end).toHaveValue('01/01/2040 13:00');
  await expect(
    page.locator('p').filter({ hasText: 'Retouched photo deadline' }).locator('time'),
  ).toHaveAttribute('datetime', '2040-01-04T06:00:00.000Z');
});

test('busy photographer reports a conflict and lets the customer change the time', async ({
  page,
}) => {
  await prepare(page);
  let attempts = 0;
  await page.route('**/v1/booking-requests', (r) => {
    attempts++;
    return r.fulfill({
      status: 409,
      json: {
        error: {
          code: 'CONFLICT',
          message: 'Schedule conflict',
          details: [{ reason: 'slot_overlap' }],
        },
      },
    });
  });
  await page.goto(bookingPath);
  await page.getByLabel(/^Tên dự án/).fill('Chụp chân dung');
  await page.getByLabel(/^Ý tưởng/).fill('Chụp ngoài trời');
  await typeTime(page.getByLabel('Bắt đầu', { exact: true }), '010120400900');
  await page.getByRole('button', { name: 'Gửi lời mời đặt lịch', exact: true }).click();
  await page.getByRole('button', { name: 'Chốt và tạo yêu cầu đặt chụp' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Có lịch trùng' })).toBeVisible();
  await expect.poll(() => attempts).toBe(1);
  await expect(page.getByLabel(/^Tên dự án/)).toHaveValue('Chụp chân dung');
  await typeTime(page.getByLabel('Bắt đầu', { exact: true }), '020120400900');
  await page.getByRole('button', { name: 'Gửi lời mời đặt lịch', exact: true }).click();
  await page.getByRole('button', { name: 'Chốt và tạo yêu cầu đặt chụp' }).click();
  await expect.poll(() => attempts).toBe(2);
});

test('a confirmed project remains available for another roster photographer', async ({ page }) => {
  await prepare(page);
  const projectId = '77777777-7777-4777-8777-777777777777';
  await page.route('**/v1/creative-projects', (r) =>
    r.fulfill({
      json: {
        data: [
          {
            id: projectId,
            ownerId: userId,
            title: 'Đã xác nhận',
            rosterLockedAt: '2026-03-01T00:00:00Z',
            roster: [{ providerId, providerType: 'photographer' }],
            bookingStatus: 'confirmed',
            projectBookings: [
              {
                providerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                providerType: 'photographer',
                status: 'confirmed',
              },
            ],
          },
          {
            id: '88888888-8888-4888-8888-888888888888',
            ownerId: userId,
            title: 'Chưa đặt lịch',
            projectBookings: [],
          },
        ],
      },
    }),
  );
  await page.goto(bookingPath);
  const select = page.getByLabel('Dự án', { exact: true });
  await select.click();
  await expect(page.getByRole('option', { name: 'Đã xác nhận' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Chưa đặt lịch' })).toBeVisible();
});
