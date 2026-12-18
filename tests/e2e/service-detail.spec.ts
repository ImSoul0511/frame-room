import { expect, test } from '@playwright/test';
import { mockSession } from './session-fixture';

const actor = '11111111-1111-4111-8111-111111111111';
const photographer = '22222222-2222-4222-8222-222222222222';
const studioId = '33333333-3333-4333-8333-333333333333';
const serviceId = '44444444-4444-4444-8444-444444444444';
const projectId = '55555555-5555-4555-8555-555555555555';

for (const scenario of [
  { mode: 'personal', active: false, width: 1280, language: 'en', theme: 'dark' },
  { mode: 'studio', active: true, width: 375, language: 'vi', theme: 'dark' },
  { mode: 'public', active: true, width: 1280, language: 'en', theme: 'light' },
  { mode: 'public', active: false, width: 375, language: 'vi', theme: 'light' },
  { mode: 'public', active: true, width: 375, language: 'vi', theme: 'light' },
]) {
  const { mode, active, width, language, theme } = scenario;
  test(
    'package detail ' + [mode, active ? 'active' : 'paused', width].join(' '),
    async ({ page }) => {
      await mockSession(page, actor);
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (appearance) => {
          localStorage.setItem('frameroom.language', appearance.language);
          localStorage.setItem('frameroom.theme', appearance.theme);
        },
        { language, theme },
      );
      const vi = language === 'vi';
      const studio = mode === 'studio';
      const managed = mode !== 'public';
      const type = studio ? 'studio' : 'photographer';
      const providerId = studio ? studioId : photographer;
      const providerName = studio ? 'North Studio' : 'An Nguyễn';
      const userName = studio ? 'north' : 'annguyen';
      const service = {
        id: serviceId,
        ownerType: type,
        studioId: studio ? studioId : null,
        photographerId: studio ? null : photographer,
        price: 2400000,
        durationMinutes: 120,
        billingUnit: 'hour',
        genre: 'event',
        photoCount: 20,
        retouchedCount: 5,
        selectionQuota: 3,
        revisionLimit: 0,
        proofingMode: 'select',
        name: 'Evening portraits',
        description: width === 375 ? '' : 'Portraits in natural light, on location.',
        previewDays: 0,
        selectionDays: 2,
        deliveryDays: 4,
        highlightsDays: 1,
        isActive: active,
      };
      const provider = {
        id: providerId,
        displayName: providerName,
        type,
        genres: ['event'],
        styles: [],
        ratingAvg: null,
        priceFrom: service.price,
      };
      const addOns = [
        {
          id: 'a1',
          name: 'Extra location',
          description: 'Add a nearby location.',
          price: 450000,
          isActive: true,
        },
        {
          id: 'a2',
          name: 'Print set',
          description: '',
          price: 200000,
          isActive: managed ? false : true,
        },
      ];
      let ownerAddOnRequests = 0;
      await page.route('**/v1/**', (route) => {
        const path = new URL(route.request().url()).pathname;
        let data: unknown = [];
        if (path === '/v1/me') {
          data = {
            id: actor,
            displayName: providerName,
            userName,
            roles: [studio ? 'studio_manager' : managed ? 'photographer' : 'client'],
          };
        } else if (path === '/v1/me/services') {
          data = managed ? [service] : [];
        } else if (path === '/v1/me/studios') {
          data = studio ? [{ id: studioId, name: providerName, userName, role: 'manager' }] : [];
        } else if (path === '/v1/me/services/' + serviceId + '/add-ons') {
          ownerAddOnRequests++;
          if (!managed) return route.fulfill({ status: 403, body: '' });
          data = addOns;
        } else if (path === '/v1/services/' + serviceId) {
          if (!active) return route.fulfill({ status: 404, body: '' });
          data = {
            service,
            provider: { ...provider, userName },
            portfolios: [],
            addOns: width === 375 ? [] : addOns,
          };
        } else if (path.startsWith(studio ? '/v1/studios/' : '/v1/photographers/')) {
          data = {
            provider,
            userName,
            services: active ? [service] : [],
            portfolios: [],
            reviews: [],
            avatarPath: 'test/avatar.webp',
          };
        }
        return route.fulfill({ json: { data } });
      });
      await page.route('**/storage/v1/object/public/avatars/test/avatar.webp', (route) =>
        route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#536894"/></svg>',
        }),
      );
      const detailPath = '/services/' + serviceId;
      const providerPath = '/providers/' + type + '/' + userName;
      const studioPath = '/studio/' + studioId + '?tab=services';
      const origin = studio
        ? studioPath
        : managed
          ? '/service-packages'
          : providerPath + '?tab=services&project=' + projectId;
      const view = vi ? 'Xem chi tiết gói' : 'View service';
      const backLabel = vi ? 'Quay lại' : 'Back';
      if (managed || (active && width === 1280)) {
        await page.goto(origin);
        await page.getByRole('link', { name: view, exact: true }).click();
      } else {
        await page.goto(detailPath + '?project=' + projectId);
      }
      const editor = page.locator('.service-detail');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const back = editor.getByRole('link', { name: backLabel, exact: true });
      await expect(back).toHaveCSS('border-radius', '999px');
      if (!active && !managed) {
        await expect(editor.getByRole('alert')).toBeVisible();
        await expect(editor.getByRole('heading', { name: service.name })).toHaveCount(0);
        await expect(back).toHaveAttribute('href', '/explore?project=' + projectId);
        await back.click();
        await expect(page).toHaveURL('/explore?project=' + projectId);
        expect(ownerAddOnRequests).toBe(0);
        return;
      }
      await expect(editor.getByRole('heading', { name: service.name, exact: true })).toBeVisible();
      await expect(editor.locator('.service-detail-provider')).toContainText('@' + userName);
      await expect(editor.locator('.service-detail-provider img')).toBeVisible();
      await expect(editor.locator('.service-detail-price strong')).toHaveText(/2[.,]400[.,]000/);
      await expect(editor.locator('.service-description')).toHaveCount(service.description ? 1 : 0);
      await expect(
        editor.getByRole('heading', { name: vi ? 'Thời hạn bàn giao' : 'Delivery deadlines' }),
      ).toBeVisible();
      await expect(
        editor.locator('.service-detail-facts dd').filter({ hasText: /^0$/ }),
      ).toHaveCount(1);
      const status = editor.locator('.service-detail-title .owned-service-status');
      const addons = editor.locator('.service-detail-add-ons');
      const edit = editor.getByRole('link', {
        name: vi ? 'Chỉnh sửa gói' : 'Edit service',
        exact: true,
      });
      if (managed) {
        await expect(status).toHaveAttribute('data-status', active ? 'active' : 'paused');
        await expect(addons.locator('.owned-service-status')).toHaveCount(2);
        await expect(edit).toHaveAttribute(
          'href',
          studio
            ? studioPath + '&editService=' + serviceId
            : '/service-packages/' + serviceId + '/edit',
        );
        await expect(back).toHaveAttribute('href', origin);
      } else {
        await expect(status).toHaveCount(0);
        await expect(
          editor.getByRole('link', { name: vi ? 'Hỏi về gói chụp' : 'Ask about this package' }),
        ).toHaveAttribute('href', /intent=contact/);
        await expect(editor.locator('a[href^="/bookings/new"]')).toHaveAttribute(
          'href',
          new RegExp('project=' + projectId),
        );
        await expect(edit).toHaveCount(0);
        expect(ownerAddOnRequests).toBe(0);
        if (width === 375)
          await expect(editor.getByText('Gói này chưa có dịch vụ bổ sung.')).toBeVisible();
        else await expect(addons.getByRole('listitem')).toHaveCount(2);
        await expect(back).toHaveAttribute('href', origin);
      }
      expect(await editor.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await editor.screenshot({
        path: '.artifacts/package-detail-' + [mode, width, theme].join('-') + '.png',
      });
      if (studio) {
        await edit.click();
        await expect(page.getByRole('dialog', { name: 'Chỉnh sửa gói' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page).toHaveURL(studioPath);
        await page.goto(detailPath);
        await expect(back).toHaveAttribute('href', studioPath);
      }
      await back.click();
      await expect(page).toHaveURL(origin);
      if (!managed) await expect(page.locator('.detail-back')).toHaveCSS('border-radius', '999px');
    },
  );
}
