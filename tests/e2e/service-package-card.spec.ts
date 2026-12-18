import { expect, test } from '@playwright/test';
import { mockSession } from './session-fixture';
import { expectReadableText } from './text-contrast';

const user = '11111111-1111-4111-8111-111111111111';
const studioId = '22222222-2222-4222-8222-222222222222';

for (const studio of [false, true]) {
  test(`service package cards show price, duration and status in the ${studio ? 'studio' : 'personal'} workspace`, async ({
    page,
  }) => {
    await mockSession(page, user);
    const width = studio ? 375 : 1280;
    await page.setViewportSize({ width, height: 840 });
    await page.addInitScript(
      (theme) => localStorage.setItem('frameroom.theme', theme),
      studio ? 'dark' : 'light',
    );
    const packages = [true, false].map((isActive, index) => ({
      id: index ? '44444444-4444-4444-8444-444444444444' : '33333333-3333-4333-8333-333333333333',
      name: index ? 'Winter editorial' : 'Morning portrait session with location consultation',
      description: 'Portrait photography with a short consultation before the shoot.',
      photoCount: 10,
      retouchedCount: 4,
      durationMinutes: 120,
      genre: 'portrait',
      price: 1500000,
      billingUnit: 'package',
      isActive,
      ownerType: studio ? 'studio' : 'photographer',
      studioId: studio ? studioId : null,
    }));
    await page.route('**/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      let data: unknown = [];
      if (path === '/v1/me')
        data = {
          id: user,
          roles: ['client', studio ? 'studio_manager' : 'photographer'],
          displayName: 'Lan',
        };
      if (path === '/v1/me/studios')
        data = studio ? [{ id: studioId, name: 'North', role: 'manager' }] : [];
      if (path === '/v1/me/services') data = packages;
      return route.fulfill({ json: { data } });
    });
    await page.goto(studio ? '/studio/' + studioId + '?tab=services' : '/service-packages');
    if (!studio) {
      await page.getByLabel('Ngôn ngữ', { exact: true }).click();
      await page.getByRole('option', { name: 'English' }).click();
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', studio ? 'dark' : 'light');
    const cards = page.locator('.owned-service-card');
    await expect(cards).toHaveCount(2);
    const colors: string[] = [];
    for (const [index, service] of packages.entries()) {
      const card = cards.nth(index);
      const header = card.locator('.owned-service-card-heading');
      const editor = studio
        ? header.getByRole('button')
        : header.getByRole('link', { name: 'Edit service' });
      await expect(header.getByRole('heading')).toHaveText(service.name);
      await expect(editor).toBeVisible();
      await expect(card.locator('p')).toHaveText(service.description);
      const details = card.locator('.owned-service-details');
      const price = details.locator('strong');
      await expect(price).toHaveText(
        new Intl.NumberFormat(studio ? 'vi-VN' : 'en-US', {
          style: 'currency',
          currency: 'VND',
          maximumFractionDigits: 0,
        }).format(service.price),
      );
      await expect(details.locator('.owned-service-duration')).toHaveText(
        studio ? '120 phút' : '120 minutes',
      );
      await expect(details.locator('.owned-service-duration svg')).toHaveAttribute(
        'aria-hidden',
        'true',
      );
      const status = details.locator('.owned-service-status');
      await expect(status).toHaveText(
        service.isActive ? (studio ? 'Đang hoạt động' : 'Active') : studio ? 'Tạm dừng' : 'Paused',
      );
      await expect(card.locator('.owned-service-status')).toHaveCount(1);
      await expect(status).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expectReadableText(status);
      colors.push(await status.evaluate((el) => getComputedStyle(el, '::before').backgroundColor));
      expect(await status.evaluate((el) => el.getBoundingClientRect().right)).toBeCloseTo(
        (await details.boundingBox())!.x + (await details.boundingBox())!.width,
      );
      const footer = (await details.boundingBox())!;
      const indicator = (await status.boundingBox())!;
      expect(indicator.y + indicator.height).toBeCloseTo(footer.y + footer.height);
      expect(await card.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      if (!studio)
        await expect(editor).toHaveAttribute('href', `/service-packages/${service.id}/edit`);
    }
    expect(colors[0]).not.toBe(colors[1]);
    for (const color of colors) expect(color).not.toBe('rgba(0, 0, 0, 0)');
    if (studio) {
      await cards.first().locator('.owned-service-card-heading').getByRole('button').click();
      await expect(page.getByRole('dialog', { name: 'Chỉnh sửa gói' })).toBeVisible();
    }
  });
}
