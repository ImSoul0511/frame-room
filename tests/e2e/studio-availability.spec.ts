import { test, expect } from '@playwright/test';
import { mockSession } from './session-fixture';

test('studio availability keeps private slots hidden and distinguishes empty and busy days on mobile', async ({
  page,
}) => {
  const id = '22222222-2222-4222-8222-222222222222';
  await mockSession(page, '11111111-1111-4111-8111-111111111111');
  await page.setViewportSize({ width: 375, height: 812 });
  let publish = false;
  let slots = [
    {
      start: '2040-01-01T02:00:00Z',
      end: '2040-01-01T04:00:00Z',
      available: false,
      availablePhotographers: 0,
    },
  ];
  const writes: string[] = [];
  await page.route('**/v1/**', (route) => {
    const req = route.request();
    if (req.method() !== 'GET') writes.push(req.url());
    const { pathname, searchParams } = new URL(req.url());
    let data: unknown = [];
    if (pathname === '/v1/me')
      data = { id: '11111111-1111-4111-8111-111111111111', roles: ['client'], displayName: 'Test' };
    if (pathname === '/v1/studios/' + id)
      data = {
        provider: {
          id,
          type: 'studio',
          displayName: 'Rose',
          genres: ['portrait'],
          styles: [],
          bio: '',
          city: 'Hue',
          ratingAvg: null,
          reviewCount: 0,
          priceFrom: null,
        },
        portfolios: [],
        services: [],
        reviews: [],
      };
    if (pathname.endsWith('/availability')) {
      expect(searchParams.get('genre')).toBe('portrait');
      data = { availabilityPublic: publish, slots };
    }
    return route.fulfill({ json: { data } });
  });
  await page.goto('/providers/studio/' + id + '#availability');
  const section = page.locator('#availability');
  await expect(section.locator('button')).toHaveCount(1);
  await expect(section.locator('.availability-slot')).toHaveCount(0);
  publish = true;
  await page.reload();
  await expect(section.locator('.availability-slot')).toBeDisabled();
  await expect(section.locator('.availability-dates button')).toBeDisabled();
  await expect(section.getByRole('status')).toBeVisible();
  slots = [];
  await page.reload();
  await expect(section.getByRole('status')).toBeVisible();
  await expect(section.locator('.availability-slot')).toHaveCount(0);
  expect(writes).toEqual([]);
});
