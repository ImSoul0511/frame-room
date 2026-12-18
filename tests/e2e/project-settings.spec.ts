import { mockSession } from './session-fixture';
import { expectReadableText } from './text-contrast';
import { expect, test, type Page } from '@playwright/test';

const ownerId = '11111111-1111-4111-8111-111111111111';
const projectId = '22222222-2222-4222-8222-222222222222';
const memberId = '33333333-3333-4333-8333-333333333333';
const groupId = 'a4444444-4444-4444-8444-444444444444';
const owner = { userId: ownerId, userName: 'owner', displayName: 'Minh', role: 'owner' };
const member = { userId: memberId, userName: 'linh', displayName: 'Linh', role: 'member' };
const projectPath = `/v1/creative-projects/${projectId}`;

async function prepare(page: Page, actorId = ownerId) {
  await mockSession(page, actorId);
  let members = [owner, ...(actorId === memberId ? [member] : [])];
  const requests: string[] = [];
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    requests.push(`${request.method()} ${path}`);
    if (path === `${projectPath}/member-candidates` && request.method() === 'POST') {
      const term = (request.postDataJSON().term as string).toLowerCase();
      const available = ['li', 'linh', 'linh@example.test'].includes(term) && members.length === 1;
      return route.fulfill({ json: { data: available ? [member] : [] } });
    }
    if (path === `${projectPath}/members` && request.method() === 'POST') {
      const input = request.postDataJSON() as { userId?: string };
      if (input.userId !== memberId)
        return route.fulfill({
          status: 404,
          json: {
            error: {
              code: 'NOT_FOUND',
              message: 'Account not found',
              details: [{ reason: 'project_member_not_found' }],
            },
          },
        });
      members = [owner, { ...member, role: 'pending' }];
      return route.fulfill({ json: { data: members[1] } });
    }
    if (path === `${projectPath}/members/${memberId}` && request.method() === 'DELETE') {
      members = [owner];
      return route.fulfill({ json: { data: { deleted: true } } });
    }
    const data =
      path === '/v1/me'
        ? { id: actorId, displayName: 'Minh', userName: 'owner', roles: ['client'] }
        : path === projectPath
          ? {
              id: projectId,
              ownerId,
              title: 'Bộ ảnh Đà Lạt',
              idea: 'Chụp kỷ niệm tại Đà Lạt với tông phim ấm.',
              bookingId: null,
              groupId: actorId === memberId ? groupId : undefined,
              referencePaths: [],
              selectedArtifactIds: [],
              brief: null,
              version: 1,
            }
          : path === `${projectPath}/members`
            ? members
            : [];
    return route.fulfill({ json: { data } });
  });
  await page.goto(`/projects/${projectId}`);
  await expect(page.getByRole('heading', { name: 'Bộ ảnh Đà Lạt', exact: true })).toBeVisible();
  return requests;
}

test('pending project invitations cannot open a project until accepted', async ({ page }) => {
  await mockSession(page, memberId);
  let accepted = false;
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === projectPath && !accepted)
      return route.fulfill({
        status: 404,
        json: {
          error: {
            code: 'NOT_FOUND',
            details: [{ reason: 'project_not_found' }],
            message: 'Missing',
          },
        },
      });
    if (path === '/v1/me/project-invitations/' + groupId)
      accepted = route.request().postDataJSON().accept;
    const project = {
      id: projectId,
      title: 'Garden shoot',
      idea: 'Light',
      ownerId,
      bookingId: null,
      referencePaths: [],
      selectedArtifactIds: [],
      version: 1,
    };
    const data =
      path === '/v1/me'
        ? { id: memberId, displayName: 'Linh', roles: ['photographer'] }
        : path === '/v1/me/project-invitations' && !accepted
          ? [{ id: groupId, title: project.title, inviter: 'Minh' }]
          : path === projectPath
            ? project
            : path === '/v1/creative-projects' && accepted
              ? [project]
              : [];
    return route.fulfill({ json: { data } });
  });
  await page.goto('/projects/' + projectId);
  await expect(page.locator('.project-workspace')).toHaveCount(0);
  await expect(page.getByRole('alert').first()).toBeVisible();
  await page.goto('/projects');
  await expect(page.locator('a[href="/projects/' + projectId + '"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Tham gia', exact: true }).click();
  await expect.poll(() => accepted).toBe(true);
  await page.goto('/projects/' + projectId);
  await expect(page.locator('.project-workspace')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Cài đặt dự án' })).toHaveCount(0);
});
test('client keeps personal navigation without studio tools or a profile switch', async ({
  page,
}) => {
  const requests = await prepare(page);
  await expect(page.locator('.avatar-trigger')).toBeVisible();
  await expect(
    page.locator('.switch-trigger, a[href="/studio"], a[href="/portfolio"]'),
  ).toHaveCount(0);
  await expect(page.locator('.photographer-account-nav a[href="/bookings"]')).toBeVisible();
  await page.goto('/studio');
  await expect(page).toHaveURL('/profile');
  await page.goto('/studio#studio-invitations');
  await expect(page).toHaveURL('/profile');
  expect(requests).not.toContain('GET /v1/me/invitations');
  await page.goto('/studio/' + projectId);
  await expect(page.locator('main [role="alert"]')).toBeVisible();
  await expect(page.locator('.studio-rail, .switch-trigger')).toHaveCount(0);
  expect(requests).not.toContain('GET /v1/me/studios');
});

test('studio initials and the two-line footer stay readable in dark mode', async ({ page }) => {
  await prepare(page);
  await page.route('**/v1/me', (route) =>
    route.fulfill({
      json: { data: { id: ownerId, displayName: 'Minh', roles: ['client', 'studio_manager'] } },
    }),
  );
  await page.addInitScript(() => localStorage.setItem('frameroom.theme', 'dark'));
  await page.route('**/v1/me/studios', (route) =>
    route.fulfill({
      json: { data: [{ id: projectId, name: 'Test', city: 'Đồng Nai', role: 'manager' }] },
    }),
  );
  await page.goto('/studio');
  await expectReadableText(page.locator('.studio-monogram'));
  await expectReadableText(page.locator('.footer-brand'));
  const tagline = page.locator('.footer-tagline');
  await expectReadableText(tagline);
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 812 });
    const brand = (await page.locator('.footer-brand').boundingBox())!;
    const line = (await tagline.boundingBox())!;
    expect(line.y).toBeGreaterThanOrEqual(brand.y + brand.height);
    expect(line.x).toBeCloseTo(brand.x);
    expect(line.x + line.width).toBeLessThanOrEqual(width);
  }
});

test('existing projects show details and manage members without the creative forms', async ({
  page,
}) => {
  const requests = await prepare(page);
  await expect(
    page.getByText('Chụp kỷ niệm tại Đà Lạt với tông phim ấm.', { exact: true }),
  ).toBeVisible();
  for (const label of [
    'Bảng cảm hứng',
    'Bạn muốn khám phá điều gì?',
    'Trợ lý sáng tạo',
    'Tên dự án',
    'Ý tưởng tổng thể',
    'Mỗi dòng một mục',
    'Soạn kế hoạch bằng AI',
  ])
    await expect(page.getByText(label, { exact: false })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Cài đặt dự án', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Thành viên dự án', exact: true })).toBeVisible();
  await expect(page.locator('.project-member-list')).toContainText('Chủ dự án');
  await expect(page.getByRole('button', { name: 'Thu hồi lời mời', exact: true })).toHaveCount(0);

  const account = page.getByRole('combobox', {
    name: 'Tên, tên tài khoản hoặc email *',
    exact: true,
  });
  await account.fill('@Li');
  await expect(page.getByRole('option', { name: /Linh/ })).toBeVisible();
  await account.press('ArrowDown');
  await account.press('Enter');
  await expect(page.locator('.project-member-list')).not.toContainText('@linh');
  await page.getByRole('button', { name: 'Mời thành viên', exact: true }).click();
  await expect(page.locator('.project-member-list')).toContainText('@linh');
  await page.reload();
  await page.getByRole('tab', { name: 'Cài đặt dự án', exact: true }).click();
  await expect(page.locator('.project-member-list')).toContainText('@linh');

  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('button', { name: 'Mời thành viên', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: `.artifacts/project-settings-${width}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Thu hồi lời mời', exact: true }).click();
  const modal = page.getByRole('dialog');
  await expect(modal).toContainText('Thu hồi lời mời gửi đến Linh?');
  await modal.getByRole('button', { name: 'Thu hồi lời mời', exact: true }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.locator('.project-member-list')).not.toContainText('@linh');
  expect(requests.some((request) => /ai-jobs|assistant|artifacts|\/chat/.test(request))).toBe(
    false,
  );
});

test('project owners can add a member by email', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await prepare(page);
  await page.getByRole('tab', { name: 'Cài đặt dự án', exact: true }).click();
  const account = page.getByRole('combobox', {
    name: 'Tên, tên tài khoản hoặc email *',
    exact: true,
  });
  await account.fill(' Linh@Example.Test ');
  const add = page.getByRole('button', { name: 'Mời thành viên', exact: true });
  await expect(add).toBeDisabled();
  const suggestion = page.getByRole('option', { name: /Linh/ });
  await expect(suggestion).not.toContainText('example.test');
  await suggestion.click();
  await expect(account).toHaveValue('Linh · @linh');
  await add.click();
  await expect(page.locator('.project-member-list')).toContainText('@linh');
  await expect(page.locator('.project-member-list')).not.toContainText('linh@example.test');
});

test('a search without eligible suggestions keeps member access intact', async ({ page }) => {
  await prepare(page);
  await page.getByRole('tab', { name: 'Cài đặt dự án', exact: true }).click();
  const input = page.getByRole('combobox', {
    name: 'Tên, tên tài khoản hoặc email *',
    exact: true,
  });
  await input.fill('missing');
  await expect(page.getByText('Không tìm thấy tài khoản có thể thêm.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mời thành viên', exact: true })).toBeDisabled();
  await expect(input).toHaveValue('missing');
  await expect(page.locator('.project-member')).toHaveCount(1);
});

test('members can view existing project information without management controls', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('frameroom.theme', 'dark'));
  await prepare(page, memberId);
  await expect(page.locator('.project-heading .status')).toHaveText('Chưa đặt lịch');
  await expect(page.locator('.project-member')).toHaveCount(2);
  await expect(page.getByRole('tab', { name: 'Cài đặt dự án', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mời thành viên', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Thu hồi lời mời', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Xóa dự án', exact: true })).toHaveCount(0);

  const chat = page.getByRole('link', { name: 'Trao đổi nhóm dự án', exact: true });
  const notes = page.locator('.project-notes');
  await expect(chat).toHaveAttribute('href', `/messages?conversation=${groupId}`);
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const chatBox = (await chat.boundingBox())!;
    const notesBox = (await notes.boundingBox())!;
    expect(notesBox.y - (chatBox.y + chatBox.height)).toBeGreaterThanOrEqual(12);
    expect(chatBox.x + chatBox.width).toBeLessThanOrEqual(width);
  }
  await chat.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/messages?conversation=${groupId}`);
});

test('studio project links keep group chat, booking, archive and restore in the active studio', async ({
  page,
}) => {
  await mockSession(page, ownerId);
  const studioId = '55555555-5555-4555-8555-555555555555';
  const base = '/studio/' + studioId;
  const bookingId = '66666666-6666-4666-8666-666666666666';
  let archived = false;
  await page.route('**/v1/**', (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me')
      data = { id: ownerId, displayName: 'Minh', roles: ['client', 'studio_manager'] };
    if (path === '/v1/me/studios') data = [{ id: studioId, name: 'Amber', role: 'manager' }];
    if (path === projectPath)
      data = {
        id: projectId,
        studioId,
        ownerId,
        groupId,
        title: 'Portrait',
        bookingStatus: 'completed',
        archived,
        referencePaths: [],
        selectedArtifactIds: [],
      };
    if (path === projectPath + '/archive') {
      archived = req.postDataJSON().archived;
      data = { archived };
    }
    if (path === '/v1/team-conversations')
      data = [
        {
          id: groupId,
          kind: 'project_group',
          projectStudioId: studioId,
          projectId,
          title: 'Portrait group',
          providerName: 'Portrait group',
        },
      ];
    if (path.endsWith('/messages'))
      data = {
        items: [
          {
            id: 'notice',
            type: 'system',
            text: 'booking_requested',
            bookingId,
            createdAt: '2026-11-12T01:00:00Z',
          },
        ],
        before: null,
      };
    return route.fulfill({ json: { data } });
  });
  const project = base + '/projects/' + projectId;
  await page.goto(project);
  await page.locator('.project-group-link').click();
  await expect(page).toHaveURL(base + '?tab=messages&conversation=' + groupId);
  await expect(page.locator('.messenger-thread-heading')).toContainText('Portrait group');
  await expect(page.locator('.studio-body a[href$="/bookings/' + bookingId + '"]')).toHaveAttribute(
    'href',
    base + '/bookings/' + bookingId,
  );
  for (const expected of [true, false]) {
    await page.goto(project + '?tab=settings');
    await page.locator('[role=tabpanel] section.panel').last().getByRole('button').last().click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: expected ? 'Lưu trữ dự án' : 'Khôi phục dự án' })
      .click();
    await expect(page).toHaveURL(base + '?tab=projects' + (expected ? '&archived=true' : ''));
    expect(archived).toBe(expected);
    await expect(page.locator('.studio-identity')).toContainText('Amber');
  }
});

test('booking agreement edits reuse the existing project title and concept', async ({ page }) => {
  await prepare(page);
  const bookingId = '44444444-4444-4444-8444-444444444444';
  const briefId = '55555555-5555-4555-8555-555555555555';
  const referencePath = `${ownerId}/reference.webp`;
  const content = {
    title: 'Bộ ảnh Đà Lạt',
    concept: 'Tông phim ấm đã thống nhất',
    shotList: [],
    lighting: [],
    checklist: [],
    milestones: [],
    requirements: {
      genre: 'portrait',
      locationType: 'studio',
      location: 'Đà Lạt',
      people: 1,
      photoCount: 20,
      retouchedCount: 5,
      revisionLimit: 2,
      budget: 1500000,
      crew: '',
      notes: '',
      referencePaths: [referencePath],
      scheduledStart: '2030-12-07T01:00:00Z',
      scheduledEnd: '2030-12-07T03:00:00Z',
    },
  };
  const brief = {
    id: briefId,
    version: 1,
    content,
    clientApproved: true,
    providerApproved: true,
    status: 'open',
  };
  await page.route(`**/v1/bookings/${bookingId}/workspace?view=brief`, (route) =>
    route.fulfill({
      json: {
        data: {
          booking: {
            id: bookingId,
            projectId,
            clientId: ownerId,
            serviceName: 'Chụp chân dung',
            status: 'confirmed',
            scheduledStart: content.requirements.scheduledStart,
            scheduledEnd: content.requirements.scheduledEnd,
            totalPrice: 1500000,
            agreedBriefVersion: 1,
            version: 1,
          },
          project: {
            id: projectId,
            title: content.title,
            idea: content.concept,
            referencePaths: [],
          },
          isClient: true,
          canManage: false,
          isProvider: false,
          room: { id: '66666666-6666-4666-8666-666666666666', status: 'open' },
          briefs: [brief],
          cancellation: null,
          gallery: null,
          review: null,
          proofing: { quota: 5, revisions: 2 },
          messages: [],
          decisions: [],
          milestones: [
            {
              id: '77777777-7777-4777-8777-777777777777',
              title: 'Chuẩn bị ánh sáng',
              status: 'todo',
              dueAt: null,
            },
          ],
          photoFeedback: [],
          images: [],
          selections: [],
          deliveries: [],
          resources: [],
        },
      },
    }),
  );
  await page.route(`**/v1/bookings/${bookingId}/brief-versions`, (route) =>
    route.fulfill({
      json: { data: { ...brief, version: 2, content: route.request().postDataJSON() } },
    }),
  );
  await page.route(
    `**/v1/bookings/${bookingId}/brief-versions/${briefId}/reference?index=0`,
    (route) =>
      route.fulfill({
        json: {
          data: {
            url: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="teal"/></svg>')}`,
          },
        },
      }),
  );
  await page.goto(`/bookings/${bookingId}`);
  await expect(page.getByRole('heading', { name: 'Chụp chân dung', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Trợ lý sáng tạo', exact: true })).toHaveCount(0);
  await expect(
    page.locator('.booking-summary').getByText('Kết thúc', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Quản lý tài nguyên', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Quyết định', { exact: true })).toHaveCount(0);
  await expect(page.locator('.booking-milestones')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: /^Tên dự án/ })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Ý tưởng tổng thể', exact: true })).toHaveCount(0);
  const referenceName = 'Ảnh tham khảo 1';
  await page.locator('.booking-brief .reference-images').scrollIntoViewIfNeeded();
  const reference = page.getByRole('img', { name: referenceName, exact: true });
  await expect(reference).toBeVisible();
  await expect(reference).toHaveJSProperty('naturalWidth', 300);
  await expect(page.getByRole('button', { name: referenceName, exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: referenceName, exact: true })).toHaveCount(0);
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({ path: `.artifacts/booking-detail-${width}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Chỉnh yêu cầu chụp', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.locator('.reference-images').scrollIntoViewIfNeeded();
  const editorReference = editor.getByRole('img', { name: referenceName });
  await expect(editorReference).toBeVisible();
  await expect(editorReference).toHaveJSProperty('naturalWidth', 300);
  const submitted = page.waitForRequest(
    (request) =>
      request.method() === 'POST' &&
      request.url().endsWith(`/bookings/${bookingId}/brief-versions`),
  );
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  expect((await submitted).postDataJSON()).toMatchObject({
    title: content.title,
    concept: content.concept,
    requirements: { people: 1, photoCount: 20, referencePaths: [referencePath] },
  });
});
