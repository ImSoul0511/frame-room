import { test, expect } from '@playwright/test';
import { mockSession } from './session-fixture';
import { resolve } from 'node:path';
const phase = process.env.FRAME_VISUAL;
test.skip(!phase, 'Isolated visual review only');
const id = (n: number) => '11720129-00af-4111-8123-' + String(n).padStart(12, '0');
const [user, provider, studio, serviceId, projectId, bookingId, thread] = [1, 2, 3, 4, 5, 6, 7].map(
  id,
);
const date = '2026-12-15T08:30:00Z';
const text =
  'Một chiều cuối năm ở Đà Lạt. Ánh sáng từ ô cửa, tông màu ấm và những khoảnh khắc tự nhiên.';
const tags = [
  { id: 'a', name: 'Natural light', nameVi: 'Ánh sáng tự nhiên', slug: 'sun', kind: 'tone' },
  { id: 'b', name: 'Lifestyle', slug: 'life', kind: 'mood' },
];
const portfolio = {
  id: id(8),
  title: 'Chiều bên khung cửa',
  ownerName: 'Linh Nguyễn',
  ownerType: 'photographer',
  photographerId: provider,
  description: text,
  genre: 'portrait',
  publishedAt: date,
  status: 'published',
};
const files = ['portrait', 'portrait2', 'fashion', 'outdoor', 'fashion2', 'outdoor2'];
const images = files.map((name, i) => ({
  id: id(20 + i),
  sortOrder: i,
  caption: [
    'Nắng muộn trên vai áo',
    'Lặng yên',
    'Buổi hẹn đầu đông',
    'Đường về',
    'Cuối tuần',
    'Dưới tán cây',
  ][i],
  tags: i === 0 ? tags : [tags[i % 2]],
  url: '/src/assets/genres/' + name + '.webp',
  proofRound: 1,
  width: 800,
  height: 1100,
  provenance: 'captured',
}));
const service = {
  id: serviceId,
  name: 'Chân dung ngoại cảnh',
  genre: 'portrait',
  durationMinutes: 120,
  price: 2400000,
  billingUnit: 'package',
  photoCount: 60,
  retouchedCount: 10,
  revisionLimit: 2,
  deliveryDays: 7,
  quantity: 1,
  description: text,
  isActive: true,
};
const schedule = { scheduledStart: '2030-12-28T08:00:00Z', scheduledEnd: '2030-12-28T10:00:00Z' };
const notices = [
  'previewDueSoon',
  'briefChangesRequested',
  'selectionSubmitted',
  'newBooking',
  'briefAccepted',
  'newInvitation',
].map((event, i) => ({
  event,
  id: id(30 + i),
  bookingId,
  createdAt: new Date(Date.parse(date) - i * 7200000).toISOString(),
  readAt: i > 2 ? date : null,
  dueAt: i === 0 ? schedule.scheduledStart : null,
}));
const reports = ['spam', 'copyright', 'spam', 'spam'].map((reason, i) => ({
  id: id(40 + i),
  targetId: id(20 + i),
  reason,
  targetType: i === 2 ? 'portfolio' : 'portfolio_image',
  createdAt: new Date(Date.parse(date) - i * 3600000).toISOString(),
  status: i === 3 ? 'resolved' : 'open',
  awaitingVerification: i === 1,
  outcome: i === 3 ? 'dismissed' : null,
  description: 'Hình ảnh xuất hiện nhiều lần với các chú thích quảng cáo khác nhau.',
}));
const messages = [
  'Chào Linh, mình muốn chụp một bộ chân dung ở Đà Lạt.',
  'Chào Mai, mình còn lịch chiều thứ bảy. Bạn thích ánh sáng tự nhiên chứ?',
  'Đúng rồi! Cho mình hỏi thêm về gói này nhé.\n/services/' + serviceId,
  'Gói này gồm hai giờ chụp và 10 ảnh chỉnh màu. Mình sẽ gửi bạn vài địa điểm đẹp.',
].map((body, i) => ({
  id: id(50 + i),
  text: body,
  createdAt: new Date(Date.parse(date) + i * 120000).toISOString(),
  senderName: i % 2 ? 'Linh Nguyễn' : 'Mai Anh',
  senderId: i % 2 ? provider : user,
  type: 'text',
}));
const conversations = ['Linh Nguyễn', 'An Studio', 'Thiên Phúc', 'Mây Workshop'].map(
  (providerName, i) => ({
    id: i ? id(70 + i) : thread,
    clientId: user,
    clientName: 'Mai Anh',
    photographerId: provider,
    providerName,
    createdAt: date,
    latestMessageAt: date,
    lastMessageAt: date,
  }),
);
for (const width of [1366, 375])
  for (const theme of ['light', 'dark'])
    test('review ' + width + ' ' + theme, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      await mockSession(page, user);
      await page.addInitScript((value) => localStorage.setItem('frameroom.theme', value), theme);
      let screen = '';
      const selected = (key: string) =>
        !process.env.FRAME_VIEW || process.env.FRAME_VIEW.split(',').includes(key);
      page.on('pageerror', (error) => expect.soft(error.message, screen).toBe(''));
      await page.route('**/v1/**', (route) => {
        const path = new URL(route.request().url()).pathname;
        const admin = screen === 'admin',
          isStudio = screen === 'studio',
          proof = screen === 'proof';
        const booking = {
          id: bookingId,
          clientId: user,
          studioId: isStudio ? studio : null,
          photographerId: isStudio ? null : provider,
          projectId,
          serviceName: service.name,
          serviceSnapshot: service,
          totalPrice: service.price,
          version: 3,
          status: proof ? 'proofing' : 'confirmed',
          agreedBriefVersion: 2,
          ...schedule,
        };
        const project = {
          id: projectId,
          ownerId: user,
          title: portfolio.title,
          bookingId,
          bookingStatus: booking.status,
          canAccessBooking: true,
          rosterLockedAt: date,
          projectBookings: [
            {
              ...booking,
              providerType: 'photographer',
              providerId: provider,
              name: portfolio.ownerName,
            },
          ],
          referencePaths: [],
        };
        const briefs = [3, 2, 1].map((version) => ({
          id: id(60 + version),
          version,
          createdAt: date,
          createdBy: user,
          status: version === 1 ? 'closed' : 'open',
          clientApproved: true,
          providerApproved: version === 2,
          content: {
            title: portfolio.title,
            concept: version === 3 ? text : 'Chân dung phong cách tự nhiên.',
            shotList: ['Chân dung cận cảnh', 'Toàn cảnh'],
            lighting: ['Ánh sáng cửa sổ'],
            checklist: [],
            milestones: [],
            requirements: {
              ...schedule,
              genre: 'portrait',
              people: version === 3 ? 2 : 1,
              location: version === 3 ? 'Biệt thự cổ, Đà Lạt' : 'Hồ Xuân Hương, Đà Lạt',
              photoCount: 60,
              retouchedCount: 10,
              revisionLimit: 2,
              budget: 2400000,
              crew: 'Stylist',
              notes: 'Ưu tiên trang phục màu kem.',
              referencePaths: [],
            },
          },
        }));
        const data: Record<string, unknown> = {
          '/v1/me': {
            id: user,
            displayName: 'Mai Anh',
            userName: 'maianh',
            roles: admin
              ? ['system_admin']
              : isStudio
                ? ['client', 'studio_manager', 'photographer']
                : ['client', 'photographer'],
          },
          '/v1/me/studios': isStudio ? [{ id: studio, role: 'manager', name: 'Mây Studio' }] : [],
          ['/v1/studios/' + studio]: {
            studio: { id: studio, name: 'Mây Studio' },
            services: [service],
          },
          ['/v1/portfolios/' + portfolio.id]: { portfolio, images },
          ['/v1/photographers/' + provider]: {
            provider: { id: provider, displayName: portfolio.ownerName },
            services: [service],
          },
          ['/v1/services/' + serviceId]: {
            service,
            provider: { displayName: portfolio.ownerName },
          },
          ['/v1/creative-projects/' + projectId]: project,
          ['/v1/bookings/' + bookingId + '/workspace']: {
            project,
            booking,
            briefs,
            studioName: isStudio ? 'Mây Studio' : null,
            photographers: [{ id: provider, displayName: portfolio.ownerName }],
            isClient: !isStudio,
            isProvider: isStudio,
            canManage: isStudio,
            proofing: { mode: 'select', quota: 10, revisions: 2 },
            gallery: proof ? { id: id(92), status: 'open_for_selection', round: 1 } : null,
            images: proof ? images : [],
            selections: [],
            milestones: [],
            messages: [],
            driveSources: [],
            photoFeedback: [],
            deliveries: [],
            resources: [],
            decisions: [],
          },
          '/v1/tags': tags,
          '/v1/me/notifications/summary': { items: notices, unreadCount: 3 },
          '/v1/me/notifications/pages': { items: notices, hasMore: false },
          '/v1/conversations': conversations,
          ['/v1/conversations/' + thread + '/messages']: { items: messages, before: null },
          '/v1/admin/reports': reports,
          ['/v1/admin/reports/' + reports[0].id]: {
            report: reports[0],
            target: { caption: images[0].caption },
            imageUrl: images[0].url,
            history: [],
          },
        };
        return route.fulfill({ json: { data: data[path] ?? [] } });
      });
      const go = async (key: string, path: string, selector: string) => {
        screen = key;
        await page.goto(path, { waitUntil: 'domcontentloaded' });
        await page.locator(selector).first().waitFor({ timeout: 6500 });
      };
      const snap = async (name: string, selector?: string) => {
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(350);
        if (selector)
          await page
            .locator(selector)
            .first()
            .evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
        await page.waitForTimeout(180);
        const info = await page.evaluate(() => [
          document.documentElement.scrollWidth,
          document.documentElement.dataset.theme,
        ]);
        expect.soft(info, name).toEqual([width, theme]);
        await page.screenshot({
          path: '.artifacts/visual/' + phase + '/' + name + '-' + width + '-' + theme + '.png',
          animations: 'disabled',
        });
      };
      const run = async (key: string, fn: () => Promise<void>) => {
        if (selected(key)) await test.step(key, fn);
      };
      await run('album', async () => {
        await go('album', '/portfolios/' + portfolio.id, '.album-photo-grid');
        await snap('post', '.portfolio-post');
        const origin = await page.evaluate(() => scrollY);
        await page.locator('.album-photo-grid button').first().click();
        await page.getByRole('dialog').first().waitFor();
        await snap('viewer');
        if (phase === 'after') {
          const info = page.locator('.album-info');
          await expect(info).toContainText(portfolio.title);
          await expect(info).toContainText(text);
          await expect(info.locator('time')).toBeVisible();
          await expect(info.locator('section')).toContainText(images[0].caption);
          expect(await page.evaluate(() => !!document.fullscreenElement)).toBe(false);
          expect(
            await page.locator('.album-pan img').evaluate((e) => getComputedStyle(e).objectFit),
          ).toBe('contain');
          if (width === 1366)
            expect((await info.boundingBox())!.width / width).toBeCloseTo(0.28, 2);
          await page.locator('.album-zoom + button').click();
          await expect(page.locator('.album-zoom')).toHaveText('150%');
          await page.locator('.album-next').click();
          await expect(page.locator('.album-zoom')).toHaveText('100%');
          await expect(info.locator('section')).toContainText(images[1].caption);
          await page.locator('.album-strip button').first().click();
          await expect(page.locator('.album-stage header b')).toHaveText('1 / 6');
          await info.locator('summary').click();
          await expect(info.locator('.album-menu button').first()).toBeVisible();
          await expect(info.locator('.album-menu button')).toHaveCount(2);
          await expect(info.locator('.album-menu button').last()).toBeVisible();
          await snap('options');
          await info.locator('.album-menu button').last().click();
          await expect(info.locator('dialog.modal')).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(info.locator('dialog.modal')).toHaveCount(0);
          await expect(info).toBeVisible();
          await info.locator('summary').click();
          if (width === 1366 && (await page.evaluate(() => document.fullscreenEnabled))) {
            const expand = page.locator('.album-stage header button').last();
            await expand.click();
            await expect
              .poll(() => page.evaluate(() => document.fullscreenElement?.className))
              .toBe('album-stage');
            await expand.click();
            await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
          }
          await page.locator('.album-stage header button').first().click();
          await expect(page.locator('.album-viewer')).toHaveCount(0);
          await expect.poll(() => page.evaluate(() => scrollY)).toBe(origin);
        }
      });
      await run('composer', async () => {
        await go('composer', '/portfolio/new', '.portfolio-picker');
        await page
          .locator('.portfolio-picker input[type=file]')
          .setInputFiles(
            files.slice(0, 4).map((f) => resolve('apps/web/src/assets/genres/' + f + '.webp')),
          );
        await page
          .locator('.portfolio-album-fields input')
          .first()
          .fill(portfolio.title, { timeout: 4200 });
        await page
          .locator('.portfolio-album-fields textarea')
          .first()
          .fill(text, { timeout: 3500 });
        await snap('composer', '.portfolio-create');
      });
      await run('messages', async () => {
        await go('messages', '/messages?conversation=' + thread, '[role=log]');
        await snap('messages', '[role=log]');
      });
      await run('booking', async () => {
        await go(
          'booking',
          '/bookings/new?providerType=photographer&providerId=' +
            provider +
            '&service=' +
            serviceId +
            '&start=' +
            encodeURIComponent(schedule.scheduledStart),
          '.booking-request-form',
        );
        await snap('booking', '.booking-request-page');
      });
      await run('detail', async () => {
        await go('detail', '/bookings/' + bookingId, '.booking-brief');
        await snap('detail', '.booking-summary');
        await snap('progress', '.booking-progress');
        await snap('changes', '.brief-version:last-of-type');
        await page.locator('.booking-brief-history summary').first().click({ timeout: 3500 });
        await snap('history', '.booking-brief-history');
        await page
          .locator('.booking-brief .booking-section-heading button')
          .first()
          .click({ timeout: 3500 });
        await snap('editor');
      });
      await run('studio', async () => {
        await go('studio', '/studio/' + studio + '/bookings/' + bookingId, '.booking-summary');
        await snap('studio', '.booking-summary');
      });
      await run('project', async () => {
        await go('project', '/projects/' + projectId, '.project-heading');
        await snap('project', '.project-heading');
      });
      await run('proof', async () => {
        await go('proof', '/projects/' + projectId + '?tab=photos', '.proofing-gallery-grid');
        await snap('proof', '#project-panel-photos');
        if (phase === 'after') {
          await page.locator('.proofing-select-photo').first().click();
          await expect(page.locator('.proofing-count')).toContainText('1/10');
          await snap('selection', '#project-panel-photos');
        }
      });
      await run('notices', async () => {
        await go('notices', '/notifications', '.notification-card');
        await snap('notices', '.main-content');
      });
      await run('admin', async () => {
        await go('admin', '/admin', '.admin-report-record');
        await snap('admin');
        await page.locator('.admin-report-record button').first().click();
        await snap('report');
      });
    });
