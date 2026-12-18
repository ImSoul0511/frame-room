import { test, expect } from '@playwright/test';
import { mockSession } from './session-fixture';

test('permission history uses private photos, distinguishes mixed decisions and protects existing consent', async ({
  page,
}) => {
  const actor = '10000000-0000-4000-8000-000000000001';
  const photographerId = '10000000-0000-4000-8000-000000000002';
  const id = '10000000-0000-4000-8000-000000000003';
  await mockSession(page, actor);
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.addInitScript(() => {
    localStorage.setItem('frameroom.language', 'en');
    localStorage.setItem('frameroom.theme', 'dark');
  });
  const requestedAt = '2026-06-01T01:00:00Z';
  const requests = ['pending', 'approved', 'declined', 'copied'].map((status) => ({
    status,
    deliveryId: status,
    photographerId,
    requestedAt,
    updatedAt: '2026-06-02T01:00:00Z',
  }));
  const photo = (name: string, mimeType = 'image/jpeg') => ({
    id: name,
    fileName: name,
    url: '/src/assets/genres/portrait.webp',
    mimeType,
  });
  const writes: string[] = [];
  await page.route('**/v1/**', (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me')
      data = { id: actor, displayName: 'Lan', roles: ['photographer'], photographerId };
    if (path === '/v1/me/portfolio-bookings')
      data = [
        {
          id,
          projectId: 'project',
          projectTitle: 'May garden',
          scheduledStart: '2026-05-29T12:00:00Z',
          clientName: 'Mai',
          clientUserName: 'mai01',
          clientAvatarPath: null,
          serviceName: 'Wedding',
          photoCount: 5,
          requests,
        },
      ];
    if (path === '/v1/bookings/' + id + '/workspace')
      data = {
        booking: { id, status: 'completed' },
        isProvider: true,
        isClient: false,
        portfolioSamples: { photographerId, requests },
        deliveries: [
          ...requests.map((r) => photo(r.deliveryId)),
          photo('portrait.webp', 'image/webp'),
          photo('raw', 'image/x-canon-cr2'),
          photo('archive', 'application/zip'),
          { ...photo('external'), driveUrl: 'https://drive.google.com/' },
        ],
      };
    if (req.method() === 'POST' && path.endsWith('/portfolio')) writes.push(path);
    return route.fulfill({ json: { data } });
  });
  await page.goto('/portfolio');
  await page.getByRole('button', { name: 'Photo Usage Permissions' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Awaiting client response · 1')).toBeVisible();
  await expect(dialog.getByText('Permission granted · 1')).toBeVisible();
  await dialog.getByLabel('Project', { exact: true }).click();
  await page.getByPlaceholder('Search projects').fill('May');
  await page.getByRole('option', { name: /May garden/ }).click();
  await dialog.getByLabel('Photo Usage Status', { exact: true }).click();
  await page.getByRole('option', { name: 'Added to draft album' }).click();
  await expect(dialog.getByText(/This did not publish/)).toBeVisible();
  await page.screenshot({ path: '.artifacts/b2-permissions.png' });
  await dialog.getByRole('button', { name: 'View photos' }).click();
  await expect(dialog.getByRole('img')).toHaveCount(4);
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Back' }).click();
  await dialog.getByRole('button', { name: 'New request' }).click();
  await expect(dialog.getByText('1 available to request')).toBeVisible();
  await dialog.getByRole('button', { name: 'Select photos' }).click();
  await expect(dialog.getByRole('img')).toHaveCount(5);
  await expect(dialog.getByRole('checkbox')).toHaveCount(1);
  const box = dialog.getByRole('checkbox', { name: 'portrait.webp' });
  await box.focus();
  await page.keyboard.press('Space');
  await dialog.getByRole('button', { name: 'Review request' }).click();
  await expect(dialog.getByRole('img')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([]);
});
