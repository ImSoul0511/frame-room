import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mockSession } from './session-fixture';

const sharp = createRequire(resolve('apps/api/package.json'))('sharp');
const actor = '11111111-1111-4111-8111-111111111111';
const providerId = '22222222-2222-4222-8222-222222222222';
const coverSelector = '.profile-cover-custom';
const stageSelector = '.cover-crop-stage';

async function gradient(width: number, height: number): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      data[i] = Math.round((x * 255) / (width - 1));
      data[i + 1] = Math.round((y * 255) / (height - 1));
      data[i + 2] = 100;
    }
  return sharp(data, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

async function visibleCrop(page: Page) {
  return page.locator(stageSelector).evaluate((stage) => {
    const image = stage.querySelector('img')!;
    const frame = stage.getBoundingClientRect();
    const shown = image.getBoundingClientRect();
    return {
      left: (frame.left - shown.left) / shown.width,
      top: (frame.top - shown.top) / shown.height,
      width: frame.width / shown.width,
      height: frame.height / shown.height,
      ratio: frame.width / frame.height,
      imageRatio: shown.width / shown.height,
    };
  });
}

for (const studio of [true, false]) {
  test(`cover composition stays 3:1 in ${studio ? 'studio settings and public preview' : 'photographer profile and public preview'}`, async ({
    page,
  }) => {
    await mockSession(page, actor);
    const type = studio ? 'studio' : 'photographer';
    const segment = studio ? 'studios' : 'photographers';
    const profileApi = '/v1/' + segment + '/' + providerId;
    const editing = studio ? '/studio/' + providerId + '?tab=settings' : '/profile';
    const publicProfile = '/providers/' + type + '/daylight';
    const legacy = await gradient(700, 1000);
    const images = new Map([[actor + '/legacy.webp', await sharp(legacy).webp().toBuffer()]]);
    let coverPath = actor + '/legacy.webp';
    let lastUpload: Buffer | undefined;
    let uploadedPath = '';
    let uploads = 0;
    await page.route('**/storage/v1/object/public/profile-covers/**', (route) => {
      const path = new URL(route.request().url()).pathname.split('/profile-covers/')[1];
      const bytes = images.get(path);
      return bytes
        ? route.fulfill({
            body: bytes,
            contentType: 'image/webp',
            headers: { 'Access-Control-Allow-Origin': '*' },
          })
        : route.abort();
    });
    await page.route('**/v1/**', async (route) => {
      const req = route.request();
      const { pathname } = new URL(req.url());
      if (!pathname.startsWith('/v1/')) return route.fallback();
      let data: unknown = [];
      if (pathname === '/v1/me')
        data = {
          id: actor,
          displayName: 'Linh',
          roles: studio ? ['client', 'studio_manager'] : ['client', 'photographer'],
        };
      if (pathname === '/v1/me/studios')
        data = studio
          ? [
              {
                id: providerId,
                name: 'Daylight',
                userName: 'daylight',
                role: 'manager',
                genres: ['portrait'],
                city: 'Hue',
                description: '',
              },
            ]
          : [];
      if (pathname === '/v1/photographers/me') data = { id: providerId, coverPath };
      if (pathname === '/v1/explore')
        data = [
          {
            id: providerId,
            type,
            displayName: 'Daylight',
            userName: 'daylight',
            coverPath,
            genres: ['portrait'],
            styles: [],
            bio: '',
            city: 'Hue',
            ratingAvg: null,
            reviewCount: 0,
            priceFrom: null,
          },
        ];
      if (pathname === profileApi || pathname === '/v1/' + segment + '/by-username')
        data = {
          provider: {
            id: providerId,
            type,
            displayName: 'Daylight',
            genres: ['portrait'],
            styles: [],
            bio: '',
            city: 'Hue',
            ratingAvg: null,
            reviewCount: 0,
            priceFrom: null,
          },
          userName: 'daylight',
          coverPath,
          services: [],
          portfolios: [],
          reviews: [],
        };
      if (pathname === '/v1/uploads' && req.method() === 'POST') {
        const form = await new Response(new Uint8Array(req.postDataBuffer()!), {
          headers: { 'content-type': req.headers()['content-type'] },
        }).formData();
        const photo = form.get('file') as File;
        lastUpload = Buffer.from(await photo.arrayBuffer());
        uploadedPath = (studio ? providerId : actor) + '/cropped-' + ++uploads + '.webp';
        images.set(
          uploadedPath,
          await sharp(lastUpload)
            .resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 93 })
            .toBuffer(),
        );
        data = { storagePath: uploadedPath };
      }
      if (
        req.method() === 'PATCH' &&
        [profileApi + '/profile-images', '/v1/photographers/me/cover'].includes(pathname)
      ) {
        coverPath = req.postDataJSON().storagePath ?? req.postDataJSON().coverPath;
        expect(coverPath).toBe(uploadedPath);
        data = { id: providerId, coverPath };
      }
      return route.fulfill({ json: { data } });
    });
    async function expectCover(viewport: number, path: string) {
      await page.setViewportSize({ width: viewport, height: 900 });
      const frame = page.locator(coverSelector);
      const image = frame.locator(':scope > img');
      await expect(image).toHaveAttribute('src', new RegExp(path.replaceAll('.', '\\.') + '$'));
      await expect(image).toHaveCSS('object-fit', 'contain');
      await expect
        .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);
      const bounds = (await frame.boundingBox())!;
      expect(bounds.width / bounds.height).toBeCloseTo(3, 2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        viewport,
      );
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(editing);
    await expectCover(1280, coverPath);
    expect(
      await page
        .locator(coverSelector + ' img')
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    ).toBe(700);
    expect(uploads).toBe(0);

    for (const [width, height, zoom, viewport] of studio
      ? [
          [700, 1200, 3, 1280],
          [1200, 800, 1, 375],
        ]
      : [
          [900, 900, 3, 1280],
          [1800, 420, 1, 375],
        ]) {
      await page.setViewportSize({ width: viewport, height: 900 });
      await page.locator('.photo-edit-cover').click();
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Chọn ảnh bìa', exact: true }).click();
      await (
        await chooser
      ).setFiles({
        name: 'gradient.png',
        mimeType: 'image/png',
        buffer: await gradient(width, height),
      });
      const modal = page.getByRole('dialog', { name: 'Đổi ảnh bìa', exact: true });
      const apply = modal.getByRole('button', { name: 'Dùng ảnh này' });
      await expect(apply).toBeEnabled();
      await modal.getByLabel('Thu phóng').press(zoom === 3 ? 'End' : 'Home');
      const horizontal = modal.getByLabel('Vị trí ngang');
      if (await horizontal.isEnabled()) await horizontal.press(zoom === 3 ? 'End' : 'Home');
      const vertical = modal.getByLabel('Vị trí dọc');
      if (await vertical.isEnabled()) await vertical.press('Home');

      if (zoom === 3) {
        const stage = page.locator(stageSelector);
        await stage.scrollIntoViewIfNeeded();
        const bounds = (await stage.boundingBox())!;
        const x = bounds.x + bounds.width / 2,
          y = bounds.y + bounds.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x - bounds.width / 3, y + bounds.height / 4);
        await page.mouse.up();
        await expect(horizontal).not.toHaveValue('1');
      }
      const preview = await visibleCrop(page);
      expect(preview.ratio).toBeCloseTo(3, 2);
      expect(preview.imageRatio).toBeCloseTo(width / height, 2);
      expect(preview.left + preview.top).toBeGreaterThan(0.03);

      const previousCover = coverPath;
      await apply.click();
      await expect.poll(() => coverPath).not.toBe(previousCover);
      await expect(page.locator(stageSelector)).toHaveCount(0);
      const { data, info } = await sharp(lastUpload!).raw().toBuffer({ resolveWithObject: true });
      expect(info.width).toBe(info.height * 3);
      for (const [fx, fy] of [
        [0.14, 0.12],
        [0.78, 0.64],
      ]) {
        const x = Math.floor(info.width * fx),
          y = Math.floor(info.height * fy);
        const offset = (y * info.width + x) * info.channels;
        expect(
          Math.abs(data[offset] - 255 * (preview.left + ((x + 0.5) / info.width) * preview.width)),
        ).toBeLessThan(3);
        expect(
          Math.abs(
            data[offset + 1] - 255 * (preview.top + ((y + 0.5) / info.height) * preview.height),
          ),
        ).toBeLessThan(3);
      }

      await expectCover(viewport, coverPath);
      await page.reload();
      await expectCover(viewport, coverPath);
      await page.locator('.photo-edit-cover').click();
      await page.getByRole('button', { name: 'Chỉnh khung ảnh bìa' }).click();
      await expect(apply).toBeEnabled();
      const reopened = await visibleCrop(page);
      expect(reopened.width).toBeCloseTo(1, 2);
      expect(reopened.height).toBeCloseTo(1, 2);
      await expect(modal.getByLabel('Thu phóng')).toHaveValue('1');
      await modal.getByRole('button', { name: 'Hủy', exact: true }).click();
      if (studio)
        await expect(page.locator('a[href="' + publicProfile + '"]')).toHaveAttribute(
          'target',
          '_blank',
        );
      await page.goto(publicProfile);
      await expectCover(1280, coverPath);
      await expectCover(375, coverPath);
      await page.goto('/explore');
      const exploreFrame = page.locator('.directory-featured[data-custom-cover="true"]');
      const exploreImage = exploreFrame.locator('img');
      await expect(exploreImage).toHaveCSS('object-fit', 'contain');
      await expect(exploreImage).toHaveAttribute(
        'src',
        new RegExp(coverPath.replaceAll('.', '\\.') + '$'),
      );
      await expect
        .poll(() =>
          exploreImage.evaluate((img: HTMLImageElement) => img.naturalWidth / img.naturalHeight),
        )
        .toBeCloseTo(3, 2);
      for (const width of [375, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        const frame = (await exploreFrame.boundingBox())!;
        const image = (await exploreImage.boundingBox())!;
        expect(frame.width / frame.height).toBeCloseTo(3, 2);
        expect(image).toEqual(frame);
      }
      await page.goto(editing);
    }
    expect(uploads).toBe(2);
  });
}
