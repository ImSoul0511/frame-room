import { expect, test } from '@playwright/test';
import { expectReadableText } from './text-contrast';

const id = '22222222-2222-4222-8222-222222222222';
const tags = [
  {
    id: 'source-tag',
    name: 'Bonaparte',
    slug: 'source-bonaparte',
    category: 'source',
    kind: 'source',
  },
  ...Array.from({ length: 11 }, (_, index) => ({
    id: 'tag-' + index,
    name: 'Studio label ' + (index + 1),
    nameVi: 'Nhãn studio ' + (index + 1),
    slug: 'label-' + (index + 1),
    kind: 'mood',
  })),
];

for (const width of [375, 1280]) {
  test(`theme contrast and tag filter layout at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 375 ? 640 : 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      localStorage.setItem('frameroom.language', 'vi');
    });
    await page.route('**/v1/**', (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === '/v1/tags'
          ? tags
          : pathname === '/v1/photographers/' + id
            ? {
                provider: {
                  id,
                  type: 'photographer',
                  displayName: 'Daylight',
                  genres: ['portrait'],
                  styles: ['Film'],
                  bio: 'Portrait photography in available light.',
                  city: 'Hue',
                  ratingAvg: null,
                  reviewCount: 0,
                  priceFrom: null,
                },
                portfolios: [],
                services: [],
                reviews: [],
              }
            : [];
      return route.fulfill({ json: { data } });
    });
    for (const theme of ['light', 'dark']) {
      await page.goto('/providers/photographer/' + id + '?tab=about');
      const root = page.locator('html');
      if (theme === 'dark') await page.locator('.theme-switcher').click();
      await expect(root).toHaveAttribute('data-theme', theme);
      const biography = page.locator('.profile-biography');
      await expect(biography).toHaveText('Portrait photography in available light.');
      await expectReadableText(biography);
      await expectReadableText(page.locator('.profile-facts dt').first());
      await expectReadableText(page.locator('.profile-tags .card-tag').first());
      await expectReadableText(page.locator('.profile-tabs button[aria-pressed="true"]'));
      await expectReadableText(page.locator('#user-search'), '::placeholder');

      await page.goto('/inspiration');
      await expect(root).toHaveAttribute('data-theme', theme);
      await page.getByRole('button', { name: 'Lọc theo nhãn', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Lọc theo nhãn' });
      const description = dialog.getByText(/Ảnh phải có đủ nhãn đã chọn/);
      const search = dialog.getByRole('searchbox', { name: 'Tìm nhãn' });
      const first = dialog.getByRole('button', { name: 'Nhãn studio 1', exact: true });
      await expectReadableText(description);
      await expectReadableText(search, '::placeholder');
      await expect(first).toBeVisible();
      await expect(dialog.getByText(/bonaparte/i)).toHaveCount(0);
      await expect(dialog.getByText('Nguồn', { exact: true })).toHaveCount(0);
      const [d, s, t] = await Promise.all([
        description.boundingBox(),
        search.boundingBox(),
        first.boundingBox(),
      ]);
      expect(d!.y + d!.height).toBeLessThan(s!.y);
      expect(s!.y + s!.height).toBeLessThan(t!.y);
      expect(await dialog.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(
        (await dialog.boundingBox())!.width,
      );
      await search.focus();
      await expect(search).toBeFocused();
      await expect(search).toHaveCSS('outline-style', 'solid');
      await search.fill('nhan studio 11');
      await expect(first).toHaveCount(0);
      await expect(
        dialog.getByRole('button', { name: 'Nhãn studio 11', exact: true }),
      ).toBeVisible();
      await search.clear();
      await first.hover();
      await expectReadableText(first);
      await first.press('Enter');
      await expect(first).toHaveAttribute('aria-pressed', 'true');
      await expectReadableText(first);
      for (let index = 2; index <= 10; index++) {
        await dialog.getByRole('button', { name: 'Nhãn studio ' + index, exact: true }).click();
      }
      const disabled = dialog.getByRole('button', { name: 'Nhãn studio 11', exact: true });
      await expect(disabled).toBeDisabled();
      await expectReadableText(disabled);
      await expect(description).toContainText('(10/10)');
      await dialog.getByRole('button', { name: 'Áp dụng bộ lọc' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(/tags=label-1/);
    }
  });
}
