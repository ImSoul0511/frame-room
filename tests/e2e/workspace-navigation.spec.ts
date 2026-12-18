import { expect, test } from '@playwright/test';
import { mockSession } from './session-fixture';

const userId = '11111111-1111-4111-8111-111111111111';
const studioId = '22222222-2222-4222-8222-222222222222';
const studio = { id: studioId, name: 'North Studio', role: 'manager', genres: [] };

const cases = [
  { name: 'client', roles: ['client'], destination: '/projects', language: 'en', theme: 'light' },
  {
    name: 'photographer',
    roles: ['photographer'],
    destination: '/bookings',
    language: 'vi',
    theme: 'dark',
  },
  {
    name: 'studio manager',
    roles: ['studio_manager'],
    destination: '/studio',
    language: 'en',
    theme: 'dark',
  },
  {
    name: 'mixed role',
    roles: ['client', 'photographer', 'studio_manager'],
    destination: '/bookings',
    language: 'vi',
    theme: 'light',
  },
];

for (const { name, roles, destination, language, theme } of cases) {
  test('personal navigation for ' + name, async ({ page }) => {
    await mockSession(page, userId);
    await page.addInitScript(
      ({ language, theme }) => {
        localStorage.setItem('frameroom.language', language);
        localStorage.setItem('frameroom.theme', theme);
      },
      { language, theme },
    );
    await page.route('**/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      const data =
        path === '/v1/me'
          ? { id: userId, displayName: 'Lan', userName: 'lan_photo', roles }
          : path === '/v1/me/studios'
            ? roles.includes('studio_manager')
              ? [studio]
              : []
            : path === '/v1/me/notifications/pages'
              ? { items: [], hasMore: false }
              : path === '/v1/me/notifications/summary'
                ? { items: [], unreadCount: 0 }
                : [];
      return route.fulfill({ json: { data } });
    });

    const vi = language === 'vi';
    const workspace = vi ? 'Không gian của bạn' : 'Your Workspace';
    const header = page.getByRole('navigation', {
      name: vi ? 'Điều hướng chính' : 'Main navigation',
    });
    const rail = page.getByRole('navigation', { name: workspace, exact: true });
    const globalWorkspace = header.getByRole('link', { name: workspace });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/home');
    await expect(header.getByRole('link')).toHaveText(
      vi
        ? ['Trang chủ', 'Khám phá', workspace, 'Giới thiệu']
        : ['Home', 'Explore', workspace, 'About'],
    );
    await expect(header.locator('a[aria-current="page"]')).toHaveAttribute('href', '/home');
    await expect(rail).toHaveCount(0);
    await expect(globalWorkspace).toHaveAttribute('href', destination);
    await globalWorkspace.click();
    await expect(page).toHaveURL(destination);
    await expect(globalWorkspace).toHaveAttribute('aria-current', 'location');
    await expect(rail.locator('a[aria-current="page"]')).toHaveAttribute('href', destination);
    const expected = [
      '/profile',
      ...(name === 'client' ? [] : ['/studio']),
      '/bookings',
      '/projects',
      ...(name === 'client' ? [] : ['/portfolio']),
      ...(roles.includes('photographer') ? ['/service-packages'] : []),
      '/notifications',
      '/settings',
    ];
    expect(
      await rail
        .getByRole('link')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
    ).toEqual(expected);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const label = name.replaceAll(' ', '-');
    await page.screenshot({ path: '.artifacts/workspace-nav-' + label + '-1280.png' });
    await page.setViewportSize({ width: 375, height: 850 });
    await page.goto('/projects?archived=true');
    await expect(globalWorkspace).toHaveAttribute('aria-current', 'location');
    await expect(rail.locator('a[aria-current="page"]')).toHaveAttribute('href', '/projects');
    await page.reload();
    await expect(rail.locator('a[aria-current="page"]')).toHaveAttribute('href', '/projects');
    await expect(header.getByRole('link').last()).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.masthead .user-search')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );
    await page.screenshot({ path: '.artifacts/workspace-nav-' + label + '-375.png' });
    await rail.locator('a[href="/notifications"]').click();
    await expect(rail.locator('a[aria-current="page"]')).toHaveAttribute('href', '/notifications');
    await page.goBack();
    await expect(page).toHaveURL('/projects?archived=true');
    await expect(rail.locator('a[aria-current="page"]')).toHaveAttribute('href', '/projects');

    if (roles.includes('studio_manager')) {
      await page.locator('.switch-trigger').click();
      await page
        .getByRole('dialog')
        .getByRole('link', { name: /North Studio/ })
        .click();
      await expect(page).toHaveURL('/studio/' + studioId);
      await expect(page.locator('.studio-rail')).toBeVisible();
      await expect(header).toHaveCount(0);
      await expect(rail).toHaveCount(0);
      await page.locator('.switch-trigger').click();
      await page.getByRole('dialog').locator('a[href="/profile"]').click();
      await expect(page).toHaveURL('/profile');
      await expect(globalWorkspace).toHaveAttribute('aria-current', 'location');
      await expect(rail.locator('a[aria-current="page"]')).toHaveAttribute('href', '/profile');
    }
  });
}
