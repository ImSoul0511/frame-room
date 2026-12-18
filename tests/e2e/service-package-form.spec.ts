import { expect, test } from '@playwright/test';
import { mockSession } from './session-fixture';

const userId = '11111111-1111-4111-8111-111111111111';
const studioId = '22222222-2222-4222-8222-222222222222';
const id = '33333333-3333-4333-8333-333333333333';

for (const { studio, editing, width, language, theme } of [
  { studio: false, editing: false, width: 1280, language: 'en', theme: 'light' },
  { studio: false, editing: true, width: 1280, language: 'vi', theme: 'dark' },
  { studio: true, editing: false, width: 375, language: 'vi', theme: 'dark' },
  { studio: true, editing: true, width: 1280, language: 'vi', theme: 'light' },
  { studio: true, editing: true, width: 375, language: 'en', theme: 'light' },
]) {
  const title = [studio ? 'studio' : 'personal', editing ? 'edit' : 'create', width];
  test('service package form ' + title.join(' '), async ({ page }) => {
    await mockSession(page, userId);
    await page.setViewportSize({ width, height: width === 375 ? 680 : 850 });
    await page.addInitScript(
      ({ language, theme }) => {
        localStorage.setItem('frameroom.language', language);
        localStorage.setItem('frameroom.theme', theme);
      },
      { language, theme },
    );
    const service = {
      id,
      studioId: studio ? studioId : null,
      ownerType: studio ? 'studio' : 'photographer',
      name: 'Portrait package',
      genre: 'portrait',
      description: 'A portrait package with planning, shooting and editing. '.repeat(14),
      price: 1500000,
      durationMinutes: 120,
      billingUnit: 'hour',
      isActive: true,
      photoCount: 20,
      retouchedCount: 5,
      revisionLimit: 2,
      previewDays: 1,
      selectionDays: 2,
      deliveryDays: 4,
    };
    const mutations: unknown[] = [];
    const expectedPath = editing
      ? '/v1/services/' + id
      : studio
        ? '/v1/studios/' + studioId + '/services'
        : '/v1/services';
    await page.route('**/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === expectedPath && route.request().method() === (editing ? 'PATCH' : 'POST')) {
        mutations.push(route.request().postDataJSON());
        if (studio && editing && width === 375 && mutations.length === 1)
          return route.fulfill({ status: 503, body: '' });
        return route.fulfill({ json: { data: service } });
      }
      const data =
        path === '/v1/me'
          ? { id: userId, displayName: 'Lan', roles: [studio ? 'studio_manager' : 'photographer'] }
          : path === '/v1/me/studios' && studio
            ? [{ id: studioId, name: 'North', role: 'manager' }]
            : path === '/v1/me/services'
              ? [service]
              : [];
      return route.fulfill({ json: { data } });
    });
    await page.goto(
      studio
        ? '/studio/' + studioId + '?tab=services'
        : editing
          ? '/service-packages/' + id + '/edit'
          : '/service-packages',
    );
    const vi = language === 'vi';
    const inDialog = studio || !editing;
    if (studio && editing) {
      await page.locator('.owned-service-card-heading').getByRole('button').click();
    } else if (inDialog) {
      await page
        .getByRole('button', {
          name: vi ? 'Thêm gói' : 'Add service',
          exact: true,
        })
        .click();
    }
    const editor = page.locator('.package-editor');
    const form = editor.locator('form.package-form');
    const body = editor.locator('.package-form-body');
    const footer = editor.locator('.package-form-footer');
    const submit = footer.getByRole('button', {
      name: editing
        ? vi
          ? 'Lưu thay đổi'
          : 'Save changes'
        : vi
          ? 'Tạo gói dịch vụ'
          : 'Create package',
    });
    const price = form.getByLabel(vi ? /^Giá \(VND\)/ : /^Price \(VND\)/);
    await expect(price).toHaveValue(vi ? '1.500.000' : '1,500,000');
    const duration = form.getByRole('spinbutton', { name: /Duration|Thời lượng/ });
    const name = form.getByRole('textbox', { name: vi ? 'Tên gói dịch vụ' : 'Package name' });
    const preview = form.getByRole('spinbutton', {
      name: vi ? 'Gửi ảnh xem trước' : 'Submit previews',
    });
    await expect(preview).not.toHaveAttribute('required', '');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const layout = () =>
      form.locator('.package-fields').evaluateAll((groups) =>
        groups.map((group) =>
          Array.from(group.children, (field) => {
            const el = field.querySelector(
              '.astryx-text-input, .fr-selector-control, input:not(.sr-only)',
            )!;
            const box = el.getBoundingClientRect();
            return { top: box.top, left: box.left, height: box.height };
          }),
        ),
      );
    const checkAlignment = async () => {
      const all = await layout();
      const controlHeight = all[0][0].height;
      expect(controlHeight).toBeGreaterThanOrEqual(44);
      for (const row of all) {
        for (const control of row) expect(control.height).toBeCloseTo(controlHeight, 0);
        if (width !== 375) {
          expect(row[1].left).toBeGreaterThan(row[0].left);
          expect(row[1].top).toBeCloseTo(row[0].top, 0);
        }
      }
      if (width !== 375 && inDialog) {
        expect(all[1][2].left).toBeGreaterThan(all[1][1].left);
        expect(all[1][2].top).toBeCloseTo(all[1][0].top, 0);
      }
    };
    await checkAlignment();
    const screen = title.join('-');
    await (inDialog ? page.getByRole('dialog') : editor).screenshot({
      path: '.artifacts/service-package-' + screen + '.png',
    });
    if (width !== 375 && inDialog) {
      const label = form.locator('.package-fields').first().locator('label').first();
      await label.evaluate((el) => {
        const detail = document.createElement('span');
        detail.textContent = ' A long label with enough text to wrap across several lines.';
        detail.dataset.testDetail = 'true';
        el.append(detail);
      });
      await checkAlignment();
      await label.locator('[data-test-detail]').evaluate((el) => el.remove());
    }
    if (inDialog) {
      const dialog = page.getByRole('dialog');
      const header = dialog.getByRole('heading', { level: 2 }).first();
      const top = (await header.boundingBox())!.y;
      const bottom = (await submit.boundingBox())!.y;
      await form
        .getByRole('heading', { name: vi ? 'Thời hạn bàn giao' : 'Delivery deadlines' })
        .evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await expect(preview).toBeInViewport({ ratio: 1 });
      await dialog.screenshot({ path: '.artifacts/service-package-' + screen + '-deadlines.png' });
      await body.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(20);
      expect((await header.boundingBox())!.y).toBeCloseTo(top, 0);
      expect((await submit.boundingBox())!.y).toBeCloseTo(bottom, 0);
      await expect(submit).toBeInViewport({ ratio: 1 });
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await dialog.screenshot({ path: '.artifacts/service-package-' + screen + '-scrolled.png' });
    }
    await name.fill('Updated portrait package');
    await duration.fill('10');
    await submit.click();
    await expect(duration).toBeFocused();
    expect(await duration.evaluate((el: HTMLInputElement) => el.validity.rangeUnderflow)).toBe(
      true,
    );
    expect(mutations).toHaveLength(0);
    await checkAlignment();
    await duration.fill('150');
    await price.fill('2750000');
    await preview.fill('1');
    await submit.click();
    if (studio && editing && width === 375) {
      await expect(footer.getByRole('alert')).toBeVisible();
      await expect(name).toHaveValue('Updated portrait package');
      await submit.click();
    }
    await expect
      .poll(() => mutations.at(-1))
      .toMatchObject({
        name: 'Updated portrait package',
        price: 2750000,
        durationMinutes: 150,
        previewDays: 1,
        billingUnit: editing ? 'hour' : 'package',
        selectionDays: editing ? 2 : null,
      });
    expect(mutations).toHaveLength(studio && editing && width === 375 ? 2 : 1);
    if (inDialog) await expect(page.getByRole('dialog')).toHaveCount(0);
  });
}
