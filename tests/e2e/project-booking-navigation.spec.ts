import { expect, test } from '@playwright/test';
import { mockSession } from './session-fixture';

test('project links select a specific booking and an authorized room independently', async ({
  page,
}) => {
  const id = (n: number) => '88000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const user = id(1);
  const projectId = id(2);
  await mockSession(page, user);
  await page.setViewportSize({ width: 375, height: 812 });
  const bookings = ['Mai', 'Lan'].map((name, i) => ({
    id: id(3 + i),
    name,
    serviceName: 'Portrait ' + name,
    status: 'confirmed',
    providerType: 'photographer',
    providerId: id(5 + i),
    scheduledStart: '2040-04-02T12:00:00Z',
    scheduledEnd: '2040-04-02T13:00:00Z',
    projectId,
    totalPrice: 1500000,
  }));
  const project = {
    id: projectId,
    title: 'Spring',
    ownerId: user,
    bookingId: bookings[0].id,
    bookingStatus: 'confirmed',
    canAccessBooking: true,
    projectBookings: bookings,
    rosterLockedAt: '2026-10-01T12:00:00Z',
  };
  const rooms = bookings.map((b, i) => ({
    id: id(7 + i),
    bookingId: b.id,
    projectId,
    projectTitle: 'Spring',
    providerName: b.name,
    clientId: user,
    clientName: 'Linh',
    roomStatus: 'open',
  }));
  const reads: string[] = [];
  await page.route('**/v1/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    let data: unknown = [];
    if (path === '/v1/me') data = { id: user, displayName: 'Linh', roles: ['client'] };
    if (path === '/v1/creative-projects/' + projectId) data = project;
    if (path === '/v1/project-conversations')
      data = rooms.filter(
        (room) => !url.searchParams.has('room') || room.id === url.searchParams.get('room'),
      );
    if (path.endsWith('/messages')) data = { items: [], before: null };
    if (path.endsWith('/workspace')) {
      const booking = bookings.find((b) => path === '/v1/bookings/' + b.id + '/workspace');
      reads.push(path);
      data = {
        booking,
        project,
        isClient: true,
        briefs: [],
        resources: [],
        photographers: [],
        deliveries: [],
        images: [],
        proofing: { quota: 3, revisions: 1 },
      };
    }
    return route.fulfill({ json: { data } });
  });
  const base = '/projects/' + projectId;
  await page.goto(base);
  await expect(page.locator('.project-heading')).toContainText('2 lịch đang thực hiện');
  await expect(page.locator('#project-panel-details')).toContainText('Portrait Mai');
  const links = page.locator('.project-roster a');
  await links.nth(1).click();
  const detail = page.locator('#project-panel-details');
  await expect(detail).toBeFocused();
  await expect(detail).toBeInViewport();
  await expect(page.locator('.project-heading')).toContainText('Portrait Lan');
  await expect(links.nth(1)).toHaveAttribute('aria-current', 'true');
  await page.goBack();
  await expect(page.locator('.project-heading')).toContainText('2 lịch đang thực hiện');
  await expect(detail).toContainText('Portrait Mai');
  await page.goForward();
  await page.reload();
  await expect(page.locator('.project-heading')).toContainText('Portrait Lan');
  await page.locator('.project-heading-actions button').click();
  const dialog = page.locator('.project-room-list');
  await expect(dialog.getByRole('button')).toHaveCount(2);
  await page.screenshot({ path: '.artifacts/recovery-project-rooms.png' });
  await dialog.getByRole('button', { name: /Lan/ }).click();
  await expect(page.locator('#quick-chat a.chat-icon')).toHaveAttribute(
    'href',
    '/messages?room=' + rooms[1].id,
  );
  expect(new URL(page.url()).searchParams.get('booking')).toBe(bookings[1].id);
  await page.goto(base + '?booking=' + id(99));
  await expect(page.getByRole('alert')).toBeVisible();
  expect(reads.some((path) => path.includes(id(99)))).toBe(false);
});
