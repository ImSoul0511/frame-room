import { expect, test } from '@playwright/test';
import { mockSession } from './session-fixture';
import { expectReadableText } from './text-contrast';

const user = '11111111-1111-4111-8111-111111111111';
const pixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=',
  'base64',
);

for (const width of [375, 1280]) {
  test(`photo metadata preserves filenames and caption drafts at ${width}px`, async ({ page }) => {
    await mockSession(page, user);
    const mobile = width === 375;
    await page.setViewportSize({ width, height: 812 });
    await page.addInitScript(({ theme }) => localStorage.setItem('frameroom.theme', theme), {
      theme: mobile ? 'dark' : 'light',
    });
    const text = {
      caption: mobile ? 'Mô tả ảnh' : 'Image caption',
      counter: mobile ? 'ký tự' : 'characters',
      limit: mobile
        ? 'Rút gọn mô tả còn tối đa 300 ký tự.'
        : 'Shorten the caption to 300 characters or fewer.',
      title: mobile ? 'Tên bộ ảnh' : 'Portfolio title',
      pick: mobile ? 'Thêm ảnh' : 'Add images',
      create: mobile ? 'Tạo bản nháp và tải ảnh' : 'Create draft and upload photos',
      upload: mobile ? 'Tải ảnh đã chọn' : 'Upload selected photos',
    };
    let transfers = 0;
    let failed = false;
    const submissions: { caption: string; sortOrder: number }[] = [];
    const album = {
      id: 'testing',
      title: 'Winter',
      description: '',
      genre: 'portrait',
      status: 'draft',
    };
    await page.route('**/v1/**', (route) => {
      const req = route.request();
      const { pathname } = new URL(req.url());
      let data: unknown = [];
      if (pathname === '/v1/me')
        data = { id: user, roles: ['client', 'photographer'], displayName: 'Photo tester' };
      if (pathname === '/v1/portfolios' && req.method() === 'POST') data = album;
      if (pathname === '/v1/uploads') data = { storagePath: 'testing/' + ++transfers + '.webp' };
      if (pathname === '/v1/portfolios/testing/images') {
        const photo = req.postDataJSON();
        submissions.push(photo);
        if (photo.sortOrder === 1 && !failed) {
          failed = true;
          return route.fulfill({
            status: 400,
            json: {
              error: {
                code: 'VALIDATION_ERROR',
                message: 'The request is not valid',
                details: [{ field: 'caption', reason: 'too_big' }],
              },
            },
          });
        }
        data = {
          ...photo,
          id: 'image-' + photo.sortOrder,
          width: 1,
          height: 1,
          url: 'data:image/png;base64,' + pixel.toString('base64'),
          tags: [],
        };
      }
      if (pathname === '/v1/me/portfolios/testing') data = { portfolio: album, images: [] };
      return route.fulfill({ json: { data } });
    });
    await page.goto('/portfolio/new');
    if (!mobile) {
      await page.getByLabel('Ngôn ngữ', { exact: true }).click();
      await page.getByRole('option', { name: 'English' }).click();
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', mobile ? 'dark' : 'light');
    await page.getByLabel(text.title).fill('Winter');
    const longName = 'winter-session-'.repeat(14) + 'frames.png';
    await page
      .getByLabel(text.pick, { exact: true })
      .setInputFiles(
        ['a.png', longName].map((name) => ({ name, mimeType: 'image/png', buffer: pixel })),
      );
    const short = page.getByRole('button', { name: 'a.png', exact: true });
    const long = page.getByRole('button', { name: longName, exact: true });
    await expect(long.locator('.photo-filename-extension')).toHaveText('.png');
    await expect(long.locator('.photo-filename-stem')).toHaveCSS('text-overflow', 'ellipsis');
    expect(
      await long.locator('.photo-filename-stem').evaluate((el) => el.scrollWidth > el.clientWidth),
    ).toBe(true);
    expect((await short.locator('img').boundingBox())?.height).toBe(
      (await long.locator('img').boundingBox())?.height,
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await short.focus();
    await page.keyboard.press('Tab');
    await expect(long).toBeFocused();
    await expect(page.getByRole('tooltip').filter({ hasText: longName })).toBeVisible();
    await long.press('Enter');
    const caption = page.getByRole('textbox', { name: text.caption, exact: true });
    const fieldError = page
      .locator('.photo-upload-fields .astryx-field-status')
      .filter({ hasText: text.limit });
    const create = page.getByRole('button', { name: text.create, exact: true });
    await expect(page.locator('.photo-upload-fields legend')).toHaveCount(0);
    const tooLong = 'é'.repeat(301);
    await caption.fill(tooLong);
    await expect(caption).toHaveValue(tooLong);
    await expect(caption).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('301/300 ' + text.counter, { exact: true })).toBeVisible();
    await expectReadableText(fieldError);
    await expect(create).toBeDisabled();
    await caption.fill('é'.repeat(300));
    await expect(page.getByText('300/300 ' + text.counter, { exact: true })).toBeVisible();
    await expect(fieldError).toHaveCount(0);
    await expect(create).toBeEnabled();
    await short.click();
    await expect(caption).toHaveValue('');
    await caption.fill('Short description');
    await long.click();
    await expect(caption).toHaveValue('é'.repeat(300));
    await create.click();
    await expect(fieldError).toBeVisible();
    await expect(caption).toHaveValue('é'.repeat(300));
    expect(submissions.find((p) => p.sortOrder === 1)?.caption).toBe('é'.repeat(300));
    await caption.fill('A corrected description');
    await expect(fieldError).toHaveCount(0);
    await page.getByRole('button', { name: text.upload, exact: true }).click();
    await expect(page).toHaveURL('/portfolios/testing?edit=1');
    expect(submissions.at(-1)?.caption).toBe('A corrected description');
    expect(transfers).toBe(2);
  });
}
