import { expect, test } from '@playwright/test';
import { mockSession } from './session-fixture';

test('studio links, refresh and browser history keep mixed roles and cached projects separate', async ({
  page,
}) => {
  const actor = '11111111-1111-4111-8111-111111111111';
  const managed = '22222222-2222-4222-8222-222222222222';
  const assigned = '33333333-3333-4333-8333-333333333333';
  const unknown = '44444444-4444-4444-8444-444444444444';
  const projects = [
    {
      id: '55555555-5555-4555-8555-555555555555',
      studioId: managed,
      title: 'Amber only',
      canManageProject: true,
    },
    {
      id: '66666666-6666-4666-8666-666666666666',
      studioId: assigned,
      title: 'Cedar only',
      canManageProject: false,
    },
    {
      id: '77777777-7777-4777-8777-777777777777',
      serviceStudioId: assigned,
      title: 'Cedar shoot',
      bookingRole: 'photographer',
      bookingId: unknown,
    },
    {
      id: '88888888-8888-4888-8888-888888888888',
      serviceStudioId: assigned,
      title: 'My purchase',
      bookingRole: 'client',
      bookingId: unknown,
    },
  ].map((p) => ({
    ...p,
    updatedAt: '2026-12-10T12:00:00Z',
    referencePaths: [],
    selectedArtifactIds: [],
  }));
  const scopes = new Set<string | null>();
  await mockSession(page, actor);
  await page.setViewportSize({ width: 375, height: 820 });
  await page.route('**/v1/**', async (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    let data: unknown = [];
    if (pathname === '/v1/me')
      data = {
        id: actor,
        displayName: 'Minh',
        roles: ['client', 'studio_manager', 'photographer'],
      };
    if (pathname === '/v1/me/studios')
      data = [
        { id: managed, name: 'Amber', role: 'manager' },
        { id: assigned, name: 'Cedar', role: 'photographer' },
      ];
    if (pathname === '/v1/creative-projects') {
      scopes.add(searchParams.get('studioId'));
      // Return both studios to exercise the UI guard independently of the SQL predicate.
      data = projects;
    }
    const project = projects.find((p) => pathname === '/v1/creative-projects/' + p.id);
    if (project) data = project;
    if (pathname.endsWith('/schedule')) data = { bookings: [], blocks: [] };
    return route.fulfill({ json: { data } });
  });
  const rail = page.locator('.studio-rail');
  const body = page.locator('.studio-body');
  await page.goto(`/studio/${managed}?tab=projects`);
  await expect(rail.getByRole('button', { name: 'Thành viên', exact: true })).toBeVisible();
  await expect(body).toContainText('Amber only');
  await expect(body).not.toContainText('Cedar');
  await body.getByRole('link', { name: /Amber only/ }).click();
  await expect(page).toHaveURL(`/studio/${managed}/projects/${projects[0].id}`);
  await page.reload();
  await expect(body.getByRole('heading', { name: 'Amber only' })).toBeVisible();
  await page.locator('.switch-trigger').click();
  await page.locator('.switch-options').getByRole('link', { name: /Cedar/ }).click();
  await expect(rail).toContainText('Cedar');
  await expect(rail.getByRole('button', { name: 'Thành viên', exact: true })).toHaveCount(0);
  await rail.getByRole('button', { name: /Dự án/i }).click();
  await expect(body).toContainText('Cedar only');
  await expect(body).toContainText('Cedar shoot');
  await expect(body).not.toContainText('Amber');
  await expect(body).not.toContainText('My purchase');
  await expect(rail.getByRole('button', { name: 'Cài đặt' })).toBeVisible();
  expect([...scopes].sort()).toEqual([managed, assigned]);
  await page.goBack();
  await page.goBack();
  await expect(body.getByRole('heading', { name: 'Amber only' })).toBeVisible();
  await page.goForward();
  await expect(rail).toContainText('Cedar');
  await page.goto(`/studio/${assigned}/projects/${projects[0].id}`);
  await expect(body.getByRole('alert')).toBeVisible();
  await expect(body).not.toContainText('Amber only');
  await page.goto(`/studio/${unknown}?tab=projects`);
  await expect(page.locator('main [role=alert]')).toBeVisible();
  await expect(rail).toHaveCount(0);
});
