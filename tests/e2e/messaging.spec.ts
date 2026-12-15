import { expect, test, type Page } from '@playwright/test';

const clientId = '11111111-1111-4111-8111-111111111111';
const providerUserId = '22222222-2222-4222-8222-222222222222';
const photographerId = '01a21166-ebdf-7226-b434-e0878e6c77b3';
const serviceId = '33333333-3333-4333-8333-333333333333';
const quoteId = '44444444-4444-4444-8444-444444444444';
const projectId = '55555555-5555-4555-8555-555555555555';
const bookingId = '66666666-6666-4666-8666-666666666666';
const roomId = '77777777-7777-4777-8777-777777777777';
const service = {
  id: serviceId,
  name: 'Portrait session',
  description: 'Outdoor portraits',
  genre: 'portrait',
  price: 1500000,
  durationMinutes: 120,
  photoCount: 20,
  retouchedCount: 5,
  billingUnit: 'package',
  isActive: true,
};

async function prepare(
  page: Page,
  side: 'client' | 'provider' = 'client',
  withQuote = false,
  studioDirect = false,
) {
  const projectUrl = process.env.VITE_SUPABASE_URL;
  test.skip(!projectUrl, 'Requires the configured public Auth client.');
  const id = side === 'client' ? clientId : providerUserId;
  const displayName = side === 'client' ? 'Client' : 'Alex';
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id,
    email: 'chat@example.test',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email' },
    user_metadata: { registration_role: 'client' },
    created_at: new Date().toISOString(),
  };
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, aud: 'authenticated', exp: now + 3600, iat: now })}.test-signature`;
  await page.addInitScript(
    ({ key, session }) => {
      localStorage.setItem('frameroom.language', 'en');
      localStorage.setItem(key, JSON.stringify(session));
    },
    {
      key: `sb-${new URL(projectUrl!).hostname.split('.')[0]}-auth-token`,
      session: {
        access_token: token,
        refresh_token: 'fixture',
        expires_at: now + 3600,
        expires_in: 3600,
        token_type: 'bearer',
        user,
      },
    },
  );
  await page.route(`${new URL(projectUrl!).origin}/**`, (route) => route.abort());
  const peer = {
    clientId,
    clientName: 'Client',
    photographerId,
    studioId: null,
    providerName: 'Alex',
  };
  type FixtureMessage = {
    id: string;
    text: string;
    type: string;
    senderId: string;
    senderStudioId?: string;
    senderName: string;
    createdAt: string;
    submissionId?: string;
  };
  const directMessages: FixtureMessage[] = withQuote
    ? [
        {
          id: 'recommendation',
          text: `${service.name}\n1,500,000 VND / package\n/services/${serviceId}`,
          type: 'text',
          senderId: providerUserId,
          senderName: 'Alex',
          createdAt: new Date().toISOString(),
        },
      ]
    : [];
  if (studioDirect) {
    directMessages.push({
      id: 'studio-reply',
      text: 'We have an opening on Friday.',
      type: 'text',
      senderId: 'other-manager',
      senderStudioId: 'studio',
      senderName: 'Daylight Studio',
      createdAt: new Date().toISOString(),
    });
  }
  const roomMessages: FixtureMessage[] = [];
  const teamMessages: FixtureMessage[] = [];
  const quotes = withQuote
    ? [
        {
          id: quoteId,
          bookingId: null,
          version: 1,
          terms: { ...service, name: 'Custom portraits', quantity: 1 },
        },
      ]
    : [];
  const sentMessages: { text: string; submissionId: string }[] = [];
  const bookingRequests: Record<string, unknown>[] = [];
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const isPost = route.request().method() === 'POST';
    let data: unknown = [];
    if (path === '/v1/me') data = { id, displayName, roles: ['client', 'photographer'] };
    if (path === '/v1/conversations')
      data = [
        {
          ...peer,
          ...(studioDirect && {
            studioId: 'studio',
            photographerId: null,
            providerName: 'Daylight Studio',
            canReplyAsStudio: side === 'provider',
          }),
          id: 'direct-thread',
        },
      ];
    if (path === '/v1/team-conversations')
      data = [
        {
          ...peer,
          id: 'team-thread',
          kind: 'studio_team',
          clientId: null,
          photographerId: null,
          studioId: 'studio',
          title: 'Daylight Studio',
        },
      ];
    if (path === `/v1/creative-projects/${projectId}`)
      data = {
        id: projectId,
        ownerId: clientId,
        title: 'City portraits',
        idea: 'Early light',
        bookingId,
        canAccessBooking: true,
      };
    if (path === `/v1/bookings/${bookingId}/workspace`)
      data = {
        booking: {
          id: bookingId,
          projectId,
          status: 'confirmed',
          serviceName: 'Portraits',
          scheduledStart: '2030-12-10T04:00:00Z',
          scheduledEnd: '2030-12-10T06:00:00Z',
          totalPrice: 100,
        },
        project: { title: 'City portraits' },
        isClient: side === 'client',
        isProvider: side === 'provider',
        room: { id: roomId, status: 'open' },
        briefs: [],
        gallery: null,
        images: [],
        selections: [],
        proofing: { quota: 2, revisions: 1 },
        deliveries: [],
      };
    if (path === '/v1/project-conversations')
      data = [
        {
          ...peer,
          id: roomId,
          bookingId,
          projectId,
          projectTitle: 'City portraits',
          roomStatus: 'open',
        },
      ];
    if (path === `/v1/photographers/${photographerId}`)
      data = { provider: { id: photographerId, displayName: 'Alex' }, services: [service] };
    if (path === '/v1/conversations/direct-thread/quotes') {
      if (isPost) {
        const quote = {
          id: quoteId,
          bookingId: null,
          version: 1,
          terms: route.request().postDataJSON(),
        };
        quotes.unshift(quote);
        data = quote;
      } else data = quotes;
    }
    if (path === '/v1/booking-requests' && isPost) {
      bookingRequests.push(route.request().postDataJSON());
      return route.fulfill({ status: 503, json: {} });
    }
    const messages =
      path === '/v1/conversations/direct-thread/messages'
        ? directMessages
        : path === '/v1/conversations/team-thread/messages'
          ? teamMessages
          : path === `/v1/shoot-rooms/${roomId}/messages`
            ? roomMessages
            : null;
    if (messages) {
      if (isPost) {
        const input = route.request().postDataJSON();
        const studioReply = messages === directMessages && studioDirect && side === 'provider';
        if (messages === directMessages) sentMessages.push(input);
        messages.push({
          id: String(messages.length + 1),
          text: input.text,
          type: 'text',
          senderId: id,
          senderStudioId: studioReply ? 'studio' : undefined,
          senderName: studioReply ? 'Daylight Studio' : displayName,
          createdAt: new Date().toISOString(),
          submissionId: route.request().headers()['idempotency-key'],
        });
      }
      data = { items: messages, before: null };
    }
    await route.fulfill({ json: { data } });
  });
  return { sentMessages, quotes, bookingRequests };
}

test('a manager replies as the studio in the shared customer inbox', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { sentMessages } = await prepare(page, 'provider', false, true);
  await page.goto('/messages');
  await page.getByRole('button', { name: 'Studio inbox', exact: true }).click();
  await expect(page).toHaveURL('/messages?tab=studio');
  await page.getByRole('link', { name: 'Client Daylight Studio' }).click();
  const thread = page.getByRole('region', { name: 'Messages: Client' });
  await expect(thread.getByText('Replying as Daylight Studio')).toBeVisible();
  await expect(thread.locator('.messenger-message.is-own')).toContainText(
    'We have an opening on Friday.',
  );
  await thread.getByRole('textbox', { name: 'Messages' }).fill('Friday works for our team.');
  await thread.getByRole('textbox', { name: 'Messages' }).press('Enter');
  await expect
    .poll(() => sentMessages.map((message) => message.text))
    .toEqual(['Friday works for our team.']);
  const reply = thread.locator('.messenger-message.is-own').filter({
    hasText: 'Friday works for our team.',
  });
  await expect(reply.getByText('Daylight Studio', { exact: true })).toBeVisible();
  await thread.getByRole('button', { name: 'Back to conversations' }).click();
  await expect(page).toHaveURL('/messages?tab=studio');
});

test('the customer sees the studio as the sender in their personal inbox', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await prepare(page, 'client', false, true);
  await page.goto('/messages');
  await expect(page.getByRole('button', { name: 'Studio inbox' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Daylight Studio', exact: true }).click();
  const incoming = page.locator('.messenger-message:not(.is-own)');
  await expect(incoming.getByText('Daylight Studio', { exact: true })).toBeVisible();
  await expect(incoming.getByText('We have an opening on Friday.')).toBeVisible();
  await expect(page.getByText('Replying as Daylight Studio')).toHaveCount(0);
});

test('internal studio groups have a separate audience and no customer booking actions', async ({
  page,
}) => {
  await prepare(page, 'provider');
  await page.goto('/messages');
  await page.getByRole('button', { name: 'Work groups', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Client', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Daylight Studio', exact: true }).click();
  await expect(page.locator('.messenger-thread')).toContainText('Current studio members');
  await expect(page.locator('.messenger-quick-action')).toHaveCount(0);
  await page.locator('.messenger-composer textarea').fill('Internal lighting plan');
  await page.locator('.messenger-composer textarea').press('Enter');
  await expect(page.getByRole('log')).toContainText('Internal lighting plan');
  await page.screenshot({ path: '.artifacts/studio-team-chat.png', fullPage: true });
  await page.getByRole('button', { name: 'Personal', exact: true }).click();
  await page.getByRole('link', { name: 'Client', exact: true }).click();
  await expect(page.getByRole('log')).not.toContainText('Internal lighting plan');
});

test('members can chat in a studio project before booking a shoot', async ({ page }) => {
  await prepare(page, 'provider');
  await page.route('**/v1/team-conversations', (route) =>
    route.fulfill({
      json: {
        data: [
          {
            id: 'team-thread',
            projectId: 'internal-project',
            kind: 'project_group',
            title: 'Spring portraits',
            studioName: 'Daylight Studio',
          },
        ],
      },
    }),
  );
  await page.goto('/messages?tab=team');
  await page.getByRole('link', { name: /Spring portraits.*Daylight Studio/ }).click();
  await expect(page.locator('.messenger-thread')).toContainText(
    'Project group chat · Daylight Studio',
  );
  const composer = page.locator('.messenger-composer textarea');
  await composer.fill('Meet at the studio');
  await composer.press('Enter');
  await expect(page.getByRole('log')).toContainText('Meet at the studio');
  await expect(page.locator('.messenger-quick-action')).toHaveCount(0);
});

test('the inbox opens an existing studio group and supports returning to the list', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await prepare(page, 'provider');
  await page.route('**/v1/project-conversations', (route) => route.fulfill({ json: { data: [] } }));
  const groupActions: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/studios/studio/team-conversation'))
      groupActions.push(request.method());
  });
  await page.goto('/messages?tab=team');
  await expect(page.locator('.messenger-thread')).toContainText('Daylight Studio');
  await expect(page).toHaveURL(/\/messages\?conversation=team-thread$/);
  await page.locator('.messenger-back').click();
  const group = page.getByRole('link', { name: 'Daylight Studio', exact: true });
  await expect(group).toBeVisible();
  await expect(page.locator('.messenger-thread')).toHaveCount(0);
  await group.click();
  await expect(page.locator('.messenger-thread')).toContainText('Daylight Studio');
  expect(groupActions).toEqual([]);
});

test('studio groups appear only in the inbox', async ({ page }) => {
  await prepare(page, 'provider');
  await page.route('**/v1/me/studios', (route) =>
    route.fulfill({
      json: {
        data: [{ id: 'studio', name: 'Daylight Studio', city: 'Hanoi', role: 'photographer' }],
      },
    }),
  );
  await page.route('**/v1/studios/studio/team-conversation', (route) => route.abort());
  await page.goto('/studio/studio');
  await expect(page.getByRole('heading', { name: 'Daylight Studio' })).toBeVisible();
  await expect(page.getByRole('button', { name: /(?:Create|Open) studio group/ })).toHaveCount(0);
  await expect(page.getByText('This studio has no shared group.')).toHaveCount(0);
  await page.goto('/messages?tab=team&view=list');
  await page.getByRole('link', { name: 'Daylight Studio', exact: true }).click();
  await expect(page.locator('.messenger-thread')).toContainText('Daylight Studio');
});

test('the work inbox shows an empty state without projects or studio groups', async ({ page }) => {
  await prepare(page, 'provider');
  await page.route('**/v1/team-conversations', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/v1/project-conversations', (route) => route.fulfill({ json: { data: [] } }));
  await page.goto('/messages?tab=team');
  await expect(page.getByText('No projects or studio groups to show.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open studio group', exact: true })).toHaveCount(0);
});

test('the inbox links directly to each existing group for members of multiple studios', async ({
  page,
}) => {
  await prepare(page, 'provider');
  await page.route('**/v1/team-conversations', (route) =>
    route.fulfill({
      json: {
        data: [
          { id: 'team-thread', studioId: 'studio', kind: 'studio_team', title: 'Daylight Studio' },
          { id: 'other-thread', studioId: 'other', kind: 'studio_team', title: 'Evening Studio' },
        ],
      },
    }),
  );
  await page.goto('/messages?tab=team');
  await expect(page.getByRole('link', { name: 'Evening Studio', exact: true })).toBeVisible();
  await expect(page.locator('.messenger-thread')).toHaveCount(0);
  await page.getByRole('link', { name: 'Daylight Studio', exact: true }).click();
  await expect(page.locator('.messenger-thread')).toContainText('Daylight Studio');
});

test('work groups include booked projects and shared projects without bookings', async ({
  page,
}) => {
  const studioProjectId = '88888888-8888-4888-8888-888888888888';
  const studioRoomId = '99999999-9999-4999-8999-999999999999';
  const sharedProjectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  await prepare(page, 'provider');
  await page.route('**/v1/project-conversations**', (route) => {
    const room = new URL(route.request().url()).searchParams.get('room');
    const threads = [
      { id: roomId, projectId, bookingId, projectTitle: 'City portraits', clientName: 'Client' },
      {
        id: studioRoomId,
        projectId: studioProjectId,
        bookingId: 'studio-booking',
        studioId: 'studio',
        projectTitle: 'Studio editorial',
        clientName: 'Client',
        providerName: 'Daylight Studio',
      },
    ];
    return route.fulfill({
      json: { data: room ? threads.filter((thread) => thread.id === room) : threads },
    });
  });
  await page.route(`**/v1/shoot-rooms/${studioRoomId}/messages**`, (route) =>
    route.fulfill({ json: { data: { items: [], before: null } } }),
  );
  const shared = {
    id: sharedProjectId,
    title: 'Crew planning',
    ownerId: clientId,
    idea: 'Lighting',
  };
  await page.route('**/v1/creative-projects', (route) =>
    route.fulfill({
      json: {
        data: [
          { id: projectId, title: 'City portraits' },
          { id: studioProjectId, title: 'Studio editorial' },
          shared,
        ],
      },
    }),
  );
  await page.route(`**/v1/creative-projects/${sharedProjectId}`, (route) =>
    route.fulfill({ json: { data: shared } }),
  );
  await page.goto('/messages');
  const work = page.getByRole('button', { name: 'Work groups', exact: true });
  await expect(page.getByRole('button', { name: 'Personal', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('link', { name: 'Client', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /City portraits/ })).toHaveCount(0);
  await work.click();
  await expect(page.getByRole('link', { name: /City portraits/ })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Daylight Studio', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Studio editorial/ })).toHaveCount(1);
  await page.getByRole('link', { name: /Studio editorial/ }).click();
  await expect(page).toHaveURL(`/messages?room=${studioRoomId}`);
  await expect(work).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Studio editorial', exact: true })).toBeVisible();
  await page.getByRole('link', { name: /Crew planning/ }).click();
  await expect(page).toHaveURL(`/projects/${sharedProjectId}`);
  await expect(page.getByRole('heading', { name: 'Crew planning' })).toBeVisible();
  await page.goto('/about');
  await page.locator('button.floating-chat').click();
  const mini = page.getByRole('dialog', { name: 'Messages' });
  await mini.getByRole('button', { name: 'Work groups', exact: true }).click();
  await mini.getByRole('link', { name: /Crew planning/ }).click();
  await expect(page).toHaveURL(`/projects/${sharedProjectId}`);
  await expect(mini).toBeHidden();
});

for (const width of [375, 1280]) {
  test(`quick chat contains both loading states at ${width}px`, async ({ page }) => {
    const vietnamese = width === 375;
    const loadingLabel = vietnamese ? 'Đang tải…' : 'Loading…';
    await page.setViewportSize({ width, height: 812 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await prepare(page);

    let openThread = () => {};
    const threadReady = new Promise<void>((resolve) => (openThread = resolve));
    let loadHistory = () => {};
    const historyReady = new Promise<void>((resolve) => (loadHistory = resolve));
    await page.route('**/ConversationThread.tsx*', async (route) => {
      await threadReady;
      await route.continue();
    });
    await page.route('**/v1/conversations/direct-thread/messages**', async (route) => {
      await historyReady;
      await route.fallback();
    });

    try {
      await page.goto('/home');
      if (vietnamese) {
        await page.getByLabel('Language', { exact: true }).click();
        await page.getByRole('option', { name: 'Tiếng Việt', exact: true }).click();
      }
      await expect(
        page.getByRole('heading', {
          name: vietnamese
            ? 'Mỗi góc nhìn, một câu chuyện.'
            : 'Every perspective, a story to tell.',
        }),
      ).toBeVisible();
      await page.locator('button.floating-chat').click();
      const mini = page.locator('#quick-chat');
      await mini.getByRole('link', { name: 'Alex', exact: true }).click();
      const threadState = mini.locator('.messenger-thread-loading').getByRole('status');
      await expect(threadState).toHaveText(loadingLabel);
      await expect(threadState).toHaveCSS('justify-content', 'center');
      await expect(threadState.locator('.astryx-spinner')).toBeVisible();
      await expect(
        mini.getByRole('button', { name: vietnamese ? 'Đóng' : 'Close', exact: true }),
      ).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );

      openThread();
      const history = mini.getByRole('log');
      const historyState = history.getByRole('status');
      await expect(historyState).toHaveText(loadingLabel);
      await expect(historyState.locator('.astryx-spinner')).toBeVisible();
      loadHistory();
      await expect(historyState).toHaveCount(0);
      await expect(mini.getByRole('textbox')).toBeEditable();
    } finally {
      openThread();
      loadHistory();
    }
  });
}

test('quick chat expands into the same direct conversation and keeps its draft', async ({
  page,
}) => {
  await prepare(page);
  await page.goto('/about');
  await page.locator('button.floating-chat').click();
  const mini = page.getByRole('dialog');
  await expect(mini.getByRole('link', { name: 'Alex', exact: true })).toBeVisible();
  await expect(mini.getByRole('link', { name: /City portraits/ })).toHaveCount(0);
  await mini.getByRole('link', { name: 'Alex', exact: true }).click();
  await mini.getByRole('textbox').fill('See you at sunrise');
  await expect(page).toHaveURL(/\/about$/);
  await mini.locator('a.chat-icon').click();
  await expect(page).toHaveURL(/\/messages\?conversation=direct-thread$/);
  const input = page.getByRole('textbox').filter({ visible: true }).last();
  await expect(input).toHaveValue('See you at sunrise');
  await input.press('Enter');
  await expect(page.locator('.messenger-history')).toContainText('See you at sunrise');
  await page.setViewportSize({ width: 375, height: 800 });
  await page.locator('.messenger-back').click();
  await expect(page.getByRole('link', { name: 'Alex', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('project messages use the shared quick chat and Messages inbox with the same draft', async ({
  page,
}) => {
  await prepare(page);
  await page.goto(`/projects/${projectId}`);
  await page
    .locator('.project-workspace .page-heading')
    .getByRole('button', { name: 'Messages', exact: true })
    .click();
  await expect(page).toHaveURL(`/projects/${projectId}`);
  const mini = page.locator('#quick-chat');
  await expect(mini).toBeVisible();
  await page.locator('.messenger-composer textarea').fill('Meet at the north entrance');
  await mini.getByRole('button', { name: 'Back to conversations' }).click();
  await expect(mini.getByRole('button', { name: 'Work groups' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await mini.getByRole('link', { name: /City portraits/ }).click();
  await mini.locator('a.chat-icon').click();
  await expect(page).toHaveURL(`/messages?room=${roomId}`);
  await expect(page.locator('.messenger-composer textarea')).toHaveValue(
    'Meet at the north entrance',
  );
  await page.locator('.messenger-composer textarea').press('Enter');
  await expect(page.getByRole('log')).toContainText('Meet at the north entrance');
  await page.goto(`/projects/${projectId}?tab=messages`);
  await expect(page).toHaveURL(`/messages?room=${roomId}`);
  await expect(page.getByRole('heading', { name: 'City portraits', exact: true })).toBeVisible();
  await expect(page.getByRole('log')).toContainText('Meet at the north entrance');
  await page.setViewportSize({ width: 375, height: 800 });
  await page.locator('.messenger-back').click();
  await expect(page.getByRole('button', { name: 'Work groups' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('link', { name: /City portraits/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('the provider sends an existing package and creates a quote from the composer', async ({
  page,
}) => {
  const { sentMessages, quotes } = await prepare(page, 'provider');
  await page.goto('/messages?conversation=direct-thread');
  const input = page.locator('.messenger-composer textarea');
  await input.fill('Draft advice');
  const quickAction = page
    .locator('.messenger-send-actions')
    .getByRole('button', { name: 'Packages and quotes' });
  await expect(
    page.locator('.messenger-thread').getByText('Private quote', { exact: true }),
  ).toHaveCount(0);
  await quickAction.click();
  const options = page.getByRole('dialog', { name: 'Packages and quotes' });
  await options.getByRole('button', { name: 'Send package' }).click();
  await expect(options).toBeHidden();
  const history = page.getByRole('log');
  await expect(history).toContainText(service.name);
  await expect(history.getByRole('link', { name: 'View package' })).toHaveAttribute(
    'href',
    `/services/${serviceId}`,
  );
  expect(sentMessages).toHaveLength(1);
  expect(sentMessages[0].submissionId).toBeTruthy();
  await expect(input).toHaveValue('Draft advice');
  await expect(quickAction).toBeFocused();

  await quickAction.press('Enter');
  await options.getByRole('button', { name: 'Create private quote' }).click();
  const quote = page.getByRole('dialog', { name: 'Private quote', exact: true });
  await expect(options).toBeHidden();
  await quote.getByRole('textbox').first().fill('Custom session');
  await quote.getByRole('button', { name: 'Send quote' }).click();
  await expect(quote).toBeHidden();
  expect(quotes[0].terms.name).toBe('Custom session');
  await expect(input).toHaveValue('Draft advice');
});

test('saving a quote closes the popup immediately and restores the draft on failure', async ({
  page,
}) => {
  await prepare(page, 'provider');
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/v1/conversations/direct-thread/quotes', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { data: [] } });
    await gate;
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto('/messages?conversation=direct-thread');
  await page.getByRole('button', { name: 'Packages and quotes', exact: true }).click();
  await page.getByRole('button', { name: 'Create private quote' }).click();
  const dialog = page.getByRole('dialog', { name: 'Private quote', exact: true });
  await dialog.getByRole('textbox').first().fill('Preserved quote');
  await dialog.getByRole('button', { name: 'Send quote' }).click();
  try {
    await expect(dialog).toBeHidden();
    await expect(page.locator('.sync-status')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('textbox').first()).toHaveValue('Preserved quote');
  await expect(dialog.getByRole('alert')).toBeVisible();
});

test('the customer can book from a received quote in compact chat without provider tools', async ({
  page,
}) => {
  const { bookingRequests } = await prepare(page, 'client', true);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/about');
  await page.locator('button.floating-chat').click();
  const chat = page.locator('#quick-chat');
  await chat.getByRole('link', { name: 'Alex', exact: true }).click();
  const composer = chat.locator('.messenger-composer');
  const input = composer.locator('textarea');
  await input.fill('My draft');
  await expect(chat.getByRole('log').getByRole('link', { name: 'View package' })).toBeVisible();
  const quickAction = composer.getByRole('button', { name: 'View private quote or book a shoot' });
  await quickAction.click();
  const options = page.getByRole('dialog', { name: 'Book a shoot' });
  await expect(options.getByRole('button', { name: 'Create private quote' })).toHaveCount(0);
  await expect(options.getByRole('button', { name: 'Send package' })).toHaveCount(0);
  const booking = page.getByRole('dialog', { name: 'Create brief and book' });
  await options.locator('.list-row').filter({ hasText: service.name }).getByRole('button').click();
  await expect(booking.getByText(service.name, { exact: true })).toBeVisible();
  await booking.getByRole('button', { name: 'Back' }).click();
  await options
    .locator('.list-row')
    .filter({ hasText: 'Custom portraits' })
    .getByRole('button')
    .click();
  await expect(booking.getByText('Custom portraits', { exact: true })).toBeVisible();
  await booking.getByLabel(/^Project name/).fill('Portraits next year');
  await booking.getByLabel(/^Concept/).fill('Outdoor headshots');
  await booking.getByLabel('Starts', { exact: true }).fill('2040-01-01T10:00');
  await booking.getByRole('button', { name: 'Send booking invitation' }).click();
  await expect.poll(() => bookingRequests.length).toBe(1);
  expect(bookingRequests[0]).toMatchObject({ quoteId });
  await expect(page).toHaveURL(/\/about$/);
  await expect(booking.locator('form [role="alert"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(booking).toBeHidden();
  await expect(chat).toBeVisible();
  await expect(quickAction).toBeFocused();
  await expect(input).toHaveValue('My draft');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
