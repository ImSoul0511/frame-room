import { test, expect } from '@playwright/test';
import { mockSession } from './session-fixture';

const user = '11111111-1111-4111-8111-111111111111';
const studioId = '22222222-2222-4222-8222-222222222222';
const id = '33333333-3333-4333-8333-333333333333';
for (const studio of [false, true])
  test(
    'edit and retire a ' +
      (studio ? 'studio' : 'personal') +
      ' package with confirmation and recovery',
    async ({ page }) => {
      await mockSession(page, user);
      await page.addInitScript(() => {
        localStorage.setItem('frameroom.theme', 'dark');
      });
      await page.setViewportSize({ width: studio ? 375 : 1280, height: 840 });
      let removed = false;
      let attempts = 0;
      let price = 1500000;
      const service = {
        id,
        name: 'Summer',
        description: '',
        price,
        genre: 'portrait',
        durationMinutes: 120,
        photoCount: 10,
        retouchedCount: 5,
        isActive: true,
        ownerType: studio ? 'studio' : 'photographer',
        studioId: studio ? studioId : null,
      };
      await page.route('**/v1/**', (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname;
        let data: unknown = [];
        if (path === '/v1/me')
          data = {
            id: user,
            roles: studio ? ['client', 'studio_manager'] : ['client', 'photographer'],
            displayName: 'Lan',
          };
        if (path === '/v1/me/studios')
          data = studio ? [{ id: studioId, name: 'North', role: 'manager' }] : [];
        if (path === '/v1/me/services') data = removed ? [] : [{ ...service, price }];
        if (path === '/v1/services/' + id && req.method() === 'PATCH') {
          price = req.postDataJSON().price;
          data = { ...service, price };
        }
        if (path === '/v1/services/' + id && req.method() === 'DELETE') {
          attempts++;
          if (attempts === 1)
            return route.fulfill({
              status: 403,
              json: {
                error: {
                  code: 'FORBIDDEN',
                  message: 'Forbidden',
                  details: [{ reason: 'forbidden' }],
                },
              },
            });
          removed = true;
          return route.fulfill({ status: 204 });
        }
        return route.fulfill({ json: { data } });
      });
      const studioUrl = '/studio/' + studioId + '?tab=services';
      await page.goto(studio ? studioUrl : '/portfolio/services/' + id + '/edit');
      const edit = page.locator('.owned-service-card button').first();
      if (studio) await edit.click();
      const field = page.locator('.package-section').getByLabel(/^Giá \(VND\)/);
      await expect(field).toHaveValue('1.500.000');
      await field.fill('2650000');
      await page.locator('.package-editor button[type=submit]').first().click();
      await expect.poll(() => price).toBe(2650000);
      if (studio) {
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await edit.click();
      }
      const editor = page.locator('.package-modal, .service-edit-layout');
      await expect(editor.locator('.package-section')).toHaveCount(5);
      await expect
        .poll(() => editor.evaluate((e) => e.scrollWidth - e.clientWidth))
        .toBeLessThanOrEqual(1);
      await editor.locator('summary').click();
      const open = editor.locator('.service-retire button');
      await open.click();
      const dialog = page.getByRole('dialog', { name: 'Xóa gói dịch vụ' });
      await expect(dialog).toContainText('Summer');
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      expect(attempts).toBe(0);
      await open.click();
      const confirm = dialog.getByRole('button', { name: 'Xóa gói dịch vụ' });
      await confirm.click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      expect(removed).toBe(false);
      await confirm.click();
      await expect.poll(() => removed).toBe(true);
      await expect(page).toHaveURL(studio ? studioUrl : '/service-packages');
      await expect(page.locator('.owned-service-card')).toHaveCount(0);
      await expect(dialog).toHaveCount(0);
    },
  );
