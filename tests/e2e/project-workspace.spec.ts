import { expect, test } from '@playwright/test';
import { mockSession } from './session-fixture';
import { expectReadableText } from './text-contrast';

const ownerId = '87000000-0000-4000-8000-000000000001';
const projectId = '87000000-0000-4000-8000-000000000002';
const bookingId = '87000000-0000-4000-8000-000000000003';
const studioId = '87000000-0000-4000-8000-000000000004';
const photographerId = '87000000-0000-4000-8000-000000000005';
const memberId = '87000000-0000-4000-8000-000000000006';
const longText = 'Địa điểm và yêu cầu chi tiết '.repeat(15).trim();
const longName = 'Nguyễn Hoàng Trần Phương Liên Khánh Tường Vân';
const project = {
  id: projectId,
  ownerId,
  title: 'Bộ ảnh bên cửa sổ',
  idea: 'Giữ tông màu tự nhiên.',
  bookingId,
  bookingStatus: 'completed',
  canAccessBooking: true,
  serviceStudioName: 'Studio Mây',
};

test('project workspace groups the agreement and opens the assigned providers from their avatars', async ({
  page,
}) => {
  await mockSession(page, ownerId);
  const supabaseUrl = process.env.VITE_SUPABASE_URL!.replace(/\/$/, '');
  await page.route(`${supabaseUrl}/rest/v1/profiles?**`, (route) =>
    route.fulfill({ json: [{ id: ownerId, avatar_path: 'fixture.webp' }] }),
  );
  await page.route(`${supabaseUrl}/storage/v1/object/public/avatars/fixture.webp`, (route) =>
    route.fulfill({
      path: 'apps/web/src/assets/genres/portrait.webp',
      contentType: 'image/webp',
    }),
  );
  const provider = (type: 'studio' | 'photographer', id: string, displayName: string) => ({
    provider: {
      type,
      id,
      displayName,
      bio: '',
      city: '',
      district: '',
      genres: ['portrait'],
      styles: [],
      ratingAvg: null,
      reviewCount: 0,
      priceFrom: null,
    },
    avatarPath: 'fixture.webp',
    services: [],
    portfolios: [],
    reviews: [],
  });
  const isBusinessApi = (url: URL) => url.pathname.startsWith('/v1/');
  await page.route(isBusinessApi, (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me') data = { id: ownerId, displayName: 'Minh', roles: ['client'] };
    if (path === `/v1/creative-projects/${projectId}`) data = project;
    if (path.endsWith('/members'))
      data = [
        { userId: ownerId, displayName: 'Minh', userName: 'minh', role: 'owner' },
        { userId: memberId, displayName: longName, userName: 'member', role: 'member' },
      ];
    if (path === `/v1/studios/${studioId}` || path === '/v1/studios/by-username')
      data = { ...provider('studio', studioId, 'Studio Mây'), userName: 'studio_may' };
    if (path === `/v1/photographers/${photographerId}` || path === '/v1/photographers/by-username')
      data = { ...provider('photographer', photographerId, 'An Phạm'), userName: 'an_pham' };
    if (path === `/v1/bookings/${bookingId}/workspace`)
      data = {
        booking: {
          id: bookingId,
          projectId,
          status: 'completed',
          studioId,
          assignedPhotographerId: photographerId,
          serviceName: 'Chân dung ánh sáng tự nhiên',
          scheduledStart: '2026-11-27T13:52:00Z',
          scheduledEnd: '2026-11-28T13:50:00Z',
          totalPrice: 1650000,
        },
        project,
        isClient: true,
        isProvider: false,
        studioName: 'Studio Mây',
        photographers: [{ id: photographerId, displayName: 'An Phạm' }],
        resources: [{ name: 'Phòng ánh sáng tự nhiên' }],
        deliveries: [],
        briefs: [
          {
            id: 'brief',
            version: 1,
            content: {
              concept: `Góc chụp gần cửa sổ.\n${longText}`,
              requirements: {
                genre: 'portrait',
                location: longText,
                photoCount: 20,
                retouchedCount: 5,
                revisionLimit: 0,
                crew: 'Một trợ lý ánh sáng.\nMột chuyên viên trang điểm.',
              },
              shotList: [],
              lighting: [],
              checklist: [],
            },
          },
        ],
      };
    return route.fulfill({ json: { data } });
  });
  await page.goto(`/projects/${projectId}`);
  const header = page.locator('.project-heading');
  const overview = page.locator('.booking-summary');
  const agreement = page.locator('.booking-brief');
  const members = page.locator('.project-members');
  const photographer = overview.getByRole('link', { name: /An Phạm/ });
  const studio = header.getByRole('link', { name: /Studio Mây/ });
  await expect(header.locator('.status')).toHaveText('Hoàn thành');
  await expect(header).toContainText('Chân dung ánh sáng tự nhiên');
  await expect(photographer).toContainText('@an_pham');
  await expect
    .poll(() =>
      photographer.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0);
  await expect(overview.locator('.booking-time-range time')).toHaveCount(2);
  await expect(overview.locator('.project-price')).toContainText('1.650.000');
  await expect(agreement.locator('.brief-concept')).toContainText(longText);
  await expect(agreement.locator('.project-agreement-metrics dd')).toHaveText(['20', '5', '0']);
  await expect(agreement.locator('.project-agreement-crew dd')).toHaveText(
    'Một trợ lý ánh sáng. Một chuyên viên trang điểm.',
  );
  await expect(members.locator('img')).toBeVisible();
  await expect(members.getByText(longName)).toBeVisible();
  await expect(members.locator('.project-avatar').last()).toHaveText('NV');
  await expect(studio.locator('.project-handle')).toHaveText('@studio_may');

  for (const width of [1280, 768, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const overviewBox = (await overview.boundingBox())!;
    const membersBox = (await members.boundingBox())!;
    if (width === 1280) expect(membersBox.x).toBeGreaterThan(overviewBox.x + overviewBox.width);
    else expect(membersBox.y).toBeGreaterThan(overviewBox.y + overviewBox.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({ path: `.artifacts/project-workspace-${width}.png`, fullPage: true });
  }
  await studio.locator('img').click();
  await expect(page).toHaveURL('/providers/studio/studio_may');
  await expect(page.locator('.profile-name')).toContainText('@studio_may');
  await page.goBack();
  await photographer.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/providers/photographer/an_pham');
  await page.goBack();
  await page.evaluate(() => localStorage.setItem('frameroom.theme', 'dark'));
  await page.reload();
  await expectReadableText(overview.locator('.project-price dd'));
  await expectReadableText(photographer.locator('.project-handle'));
  await page.goto(`/providers/studio/${studioId}?project=${projectId}`);
  await expect(page).toHaveURL(`/providers/studio/studio_may?project=${projectId}`);
});
test('studio reassignment keeps reservations and blocks a conflicting retry', async ({ page }) => {
  await mockSession(page, ownerId);
  const writes: unknown[] = [];
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me') data = { id: ownerId, displayName: 'Minh', roles: ['client'] };
    if (path.endsWith('/workspace'))
      data = {
        booking: {
          id: bookingId,
          projectId,
          version: 3,
          studioId,
          status: 'confirmed',
          serviceName: 'Portrait',
          scheduledStart: '2030-06-01T08:00:00Z',
          scheduledEnd: '2030-06-01T09:00:00Z',
          totalPrice: 500000,
        },
        project,
        canManage: true,
        isProvider: true,
        isClient: false,
        briefs: [],
        images: [],
        photographers: [],
        resources: [{ resourceId: 'room', name: 'Room A' }],
        deliveries: [],
        proofing: { quota: 1 },
      };
    if (path.endsWith('/available-resources'))
      data = [
        { id: 'room', name: 'Room A', type: 'room', isAvailable: true },
        { id: 'camera', name: 'Camera B', type: 'equipment', isAvailable: true },
      ];
    if (path.endsWith('/available-photographers'))
      data = [
        {
          id: photographerId,
          displayName: 'An',
          isAssigned: true,
          isAvailable: writes.length === 0,
        },
        { id: memberId, displayName: 'Linh', isAssigned: false, isAvailable: true },
        {
          id: 'busy',
          displayName: 'Đã có lịch',
          isAssigned: false,
          isAvailable: false,
          conflicts: [{ start: '2030-06-01T08:00:00Z', end: '2030-06-01T09:00:00Z' }],
        },
      ];
    if (path.endsWith('/team') && request.method() === 'POST') {
      writes.push(request.postDataJSON());
      if (writes.length === 1)
        return route.fulfill({
          status: 409,
          json: {
            error: {
              code: 'CONFLICT',
              message: 'Schedule conflict',
              details: [{ reason: 'slot_overlap' }],
            },
          },
        });
      data = { id: bookingId, status: 'confirmed', version: 4 };
    }
    return route.fulfill({ json: { data } });
  });
  await page.goto('/bookings/' + bookingId);
  const label = 'Đổi ê-kíp và tài nguyên';
  await page.getByRole('button', { name: label }).click();
  const modal = page.getByRole('dialog');
  const submit = modal.getByRole('button', { name: label });
  await expect(modal.getByLabel(/Đã có lịch/)).toBeDisabled();
  await expect(modal.getByLabel(/Room A/)).toBeChecked();
  await modal.getByLabel(/Camera B/).check();
  await modal.locator('textarea').fill('Bổ sung thiết bị');
  await submit.click();
  await expect.poll(() => writes.length).toBe(1);
  await expect(modal.getByRole('alert')).toContainText('Có lịch trùng');
  await expect(modal.locator('.booking-assignment small').first()).toBeVisible();
  await expect(submit).toBeDisabled();
  await modal.getByLabel(/An/).uncheck();
  await modal.getByLabel(/Linh/).check();
  await submit.click();
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1]).toMatchObject({
    photographerIds: [memberId],
    resourceIds: ['room', 'camera'],
    version: 3,
  });
});
