import { expect, test, type Page } from '@playwright/test';
import { expectReadableText } from './text-contrast';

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
  const session = {
    access_token: token,
    refresh_token: 'fixture',
    expires_at: now + 3600,
    expires_in: 3600,
    token_type: 'bearer',
    user,
  };
  await page.addInitScript(
    ({ key, session }) => {
      localStorage.setItem('frameroom.language', 'en');
      localStorage.setItem(key, JSON.stringify(session));
    },
    {
      key: `sb-${new URL(projectUrl!).hostname.split('.')[0]}-auth-token`,
      session,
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
    bookingId?: string;
    bookingServiceName?: string;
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
    if (path === '/v1/me')
      data = {
        id,
        displayName,
        roles: [
          'client',
          'photographer',
          ...(studioDirect && side === 'provider' ? ['studio_manager'] : []),
        ],
      };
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
        const message = {
          id: String(messages.length + 1),
          text: input.text,
          type: 'text',
          senderId: id,
          senderStudioId: studioReply ? 'studio' : undefined,
          senderName: studioReply ? 'Daylight Studio' : displayName,
          createdAt: new Date().toISOString(),
          submissionId: route.request().headers()['idempotency-key'],
        };
        messages.push(message);
        return route.fulfill({ json: { data: message } });
      }
      data = { items: messages.toReversed(), before: null };
    }
    await route.fulfill({ json: { data } });
  });
  return { sentMessages, quotes, bookingRequests, session, directMessages };
}

test('service inquiry fills the composer, protects a draft and never auto-sends', async ({
  page,
}) => {
  const { sentMessages } = await prepare(page);
  await page.route('**/v1/conversations', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ json: { data: { id: 'direct-thread' } } })
      : route.fallback(),
  );
  await page.route('**/v1/photographers/' + photographerId, (route) =>
    route.fulfill({
      json: {
        data: {
          provider: {
            id: photographerId,
            type: 'photographer',
            displayName: 'Alex',
            genres: ['portrait'],
            styles: [],
            bio: '',
            city: 'Hanoi',
            ratingAvg: null,
            reviewCount: 0,
            priceFrom: null,
          },
          services: [service],
          reviews: [],
          portfolios: [],
        },
      },
    }),
  );
  await page.route('**/v1/photographers/*/availability*', (route) =>
    route.fulfill({ json: { data: { availabilityPublic: false, slots: [] } } }),
  );
  await page.route('**/v1/services/' + serviceId, (route) =>
    route.fulfill({ json: { data: { service, provider: { displayName: 'Alex' } } } }),
  );
  const path =
    '/providers/photographer/' + photographerId + '?intent=contact&askService=' + serviceId;
  await page.goto(path);
  const field = page.locator('#quick-chat textarea');
  await expect(field).toHaveValue(/Hello Alex[\s\S]+Portrait session/);
  const packageCard = page.locator('#quick-chat .messenger-service-attachment');
  await expect(packageCard).toContainText('Portrait session');
  await expect(packageCard).toContainText('Alex');
  await expect(field).not.toHaveValue(/\/services\//);
  await expect
    .poll(() => field.evaluate((el) => el.getBoundingClientRect().height))
    .toBeGreaterThan(40);
  await field.fill('My draft');
  await expect(field).toHaveValue('My draft');
  await page
    .locator('#quick-chat .messenger-attachment-ready')
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect(packageCard).toHaveCount(0);
  page.once('dialog', (prompt) => prompt.dismiss());
  await page.goto(path);
  await expect(field).toHaveValue('My draft');
  expect(sentMessages).toHaveLength(0);
});

test('package cards preserve message text and explain current and unavailable catalog details', async ({
  page,
}) => {
  const { directMessages } = await prepare(page);
  const retiredId = '88888888-8888-4888-8888-888888888888';
  const missingId = '99999999-9999-4999-8999-999999999999';
  for (const [id, text, packageId] of [
    ['current', 'Original inquiry', serviceId],
    ['retired', 'Earlier discussion', retiredId],
    ['missing', 'Historic discussion', missingId],
  ])
    directMessages.push({
      id,
      text: `${text}\n/services/${packageId}`,
      type: 'text',
      senderId: providerUserId,
      senderName: 'Alex',
      createdAt: new Date().toISOString(),
    });
  await page.route('**/v1/services/*', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1);
    return id === missingId
      ? route.fulfill({ status: 404, json: {} })
      : route.fulfill({
          json: {
            data: {
              service: { ...service, id, isActive: id !== retiredId },
              provider: { displayName: 'Alex' },
            },
          },
        });
  });
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/messages?conversation=direct-thread');
  const history = page.getByRole('log');
  await expect(history).toContainText('Original inquiry');
  await expect(history).toContainText('Earlier discussion');
  await expect(history).toContainText('Historic discussion');
  await expect(history.getByText('Current package details')).toHaveCount(2);
  await expect(history).toContainText('120 minutes');
  await expect(history).toContainText('This package is currently inactive');
  await expect(history).toContainText(
    'This package is no longer available or you cannot access it.',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
test('floating chat scrolls many conversations and keeps Froom without redundant copy', async ({
  page,
}) => {
  await prepare(page);
  let count = 0;
  await page.route('**/v1/conversations?scope=direct', (route) =>
    route.fulfill({
      json: {
        data: Array.from({ length: count }, (_, i) => ({
          id: 'thread' + i,
          clientId: clientId,
          providerName: 'Studio ' + i,
          photographerId,
          clientName: 'Client',
          latestMessageAt: '2030-01-01T00:00:00Z',
        })),
      },
    }),
  );
  await page.goto('/about');
  await page.locator('button.floating-chat').click();
  const chat = page.locator('#quick-chat');
  await expect(chat.locator('.assistant-list-row')).toBeVisible();
  await expect(chat.locator('.inbox-list-empty')).toHaveCount(0);
  count = 60;
  await page.reload();
  await page.locator('button.floating-chat').click();
  const list = chat.locator('.messenger-conversations');
  await expect(list.locator('.messenger-conversation')).toHaveCount(61);
  await expect(list.locator('.messenger-conversation').first()).toHaveClass(/assistant-list-row/);
  const search = chat.getByRole('searchbox', { name: 'Search' });
  await search.fill('Studio 59');
  await expect(list.locator('.messenger-conversation')).toHaveCount(2);
  await expect(list).toContainText('Studio 59');
  await search.clear();
  await expect(list.locator('.messenger-conversation')).toHaveCount(61);
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: width === 375 ? 510 : 760 });
    await expect.poll(() => list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect(chat.locator('.inbox-filters')).toBeInViewport();
    await expect
      .poll(() =>
        chat.evaluate(
          (el) =>
            el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().bottom <= innerHeight,
        ),
      )
      .toBe(true);
    await page.screenshot({ path: '.artifacts/b2-chat-' + width + '.png' });
  }
});
test('the personal inbox shows no loading text while team messages are pending', async ({
  page,
}) => {
  await prepare(page);
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/v1/team-conversations', async (route) => {
    await hold;
    return route.fallback();
  });
  try {
    await page.goto('/messages');
    const inbox = page.locator('.messenger-conversations');
    await expect(inbox.locator('a[href*="direct-thread"]')).toBeVisible();
    await expect(inbox.locator('.loading')).toHaveCount(0);
  } finally {
    release();
  }
});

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

test('the composer expands with multiline text and sends with an icon', async ({ page }) => {
  const { sentMessages } = await prepare(page);
  await page.goto('/messages?conversation=direct-thread');
  const composer = page.locator('.messenger-composer');
  const input = composer.locator('textarea');
  const send = composer.getByRole('button', { name: 'Send', exact: true });
  await expect(send.locator('svg')).toBeVisible();
  await expect(send).toHaveText('');
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await expect(input).toBeVisible();
    const compact = (await composer.boundingBox())!.height;
    expect(compact).toBeLessThanOrEqual(68);
    await input.click();
    await input.fill('First line\nSecond line\nThird line');
    expect((await composer.boundingBox())!.height).toBeGreaterThan(compact + 20);
    await input.fill('Word\n'.repeat(25));
    expect(await input.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await input.fill('Draft to keep');
    await page.locator('.messenger-history').click();
    await expect(input).toHaveValue('Draft to keep');
    expect((await composer.boundingBox())!.height).toBe(compact);
    expect(await composer.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await input.click();
  await send.click();
  await expect.poll(() => sentMessages.map((m) => m.text)).toEqual(['Draft to keep']);
});

test('recipient names, messages and composer actions stay readable in dark mode', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await prepare(page, 'client', true);
  await page.goto('/messages');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  const recipient = page.getByRole('link', { name: 'Alex', exact: true });
  await page.mouse.move(0, 0);
  await expectReadableText(recipient.locator('.messenger-conversation-name'));
  await expectReadableText(page.locator('.messenger-sidebar-header h2'));
  await recipient.click();
  await expectReadableText(recipient.locator('.messenger-conversation-name'));
  await expectReadableText(page.getByRole('heading', { name: 'Alex' }));
  await expectReadableText(page.locator('.messenger-message-meta strong').first());
  await expectReadableText(page.getByRole('link', { name: 'View package' }));
  await expectReadableText(page.locator('.messenger-quick-action'));
  await page.locator('.messenger-quick-action').hover();
  await expectReadableText(page.locator('.messenger-quick-action'));

  await page.goto('/home');
  await page.locator('.floating-chat').click();
  const quickChat = page.locator('#quick-chat');
  await expectReadableText(
    quickChat
      .getByRole('link', { name: 'Alex', exact: true })
      .locator('.messenger-conversation-name'),
  );
  await expectReadableText(quickChat.locator('.assistant-list-row small'));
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
  const back = page.locator('.messenger-back');
  await expect(back).toHaveCSS('border-radius', '999px');
  await back.click();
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

test('closed chat loads only activity until the user opens the inbox', async ({ page }) => {
  await prepare(page);
  const lists: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (['/v1/conversations', '/v1/project-conversations', '/v1/team-conversations'].includes(path))
      lists.push(path);
  });
  await page.route('**/v1/me/message-activity', (route) =>
    route.fulfill({ json: { data: [{ id: 'direct-thread', latestIncomingMessageId: 'new' }] } }),
  );
  await page.goto('/about');
  await expect(page.locator('.floating-chat .message-unread-dot')).toBeVisible({ timeout: 15000 });
  expect(lists).toEqual([]);
  await page.locator('.floating-chat').click();
  await expect(
    page.locator('#quick-chat').getByRole('link', { name: 'Alex', exact: true }),
  ).toBeVisible();
  expect(lists).toContain('/v1/conversations');
});
test('slow and failed sends keep the next draft, including after reload', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { sentMessages } = await prepare(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const attempts: string[] = [];
  await page.route('**/v1/conversations/direct-thread/messages', async (route) => {
    attempts.push(route.request().headers()['idempotency-key']);
    if (attempts.length > 1) return route.fallback();
    await gate;
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto('/messages?conversation=direct-thread');
  const composer = page.locator('.messenger-composer');
  const input = composer.locator('textarea');
  await input.fill('Hẹn bạn sáng mai');
  await input.press('Enter');
  try {
    await expect(input).toHaveValue('');
    await input.fill('Ở cổng chính nhé');
    await input.press('Enter');
    await expect.poll(() => attempts.length).toBe(1);
  } finally {
    release();
  }
  const retry = composer.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  await page.reload();
  await expect(input).toHaveValue('Ở cổng chính nhé');
  await retry.click();
  await expect.poll(() => sentMessages.length).toBe(1);
  expect(attempts[0]).toBeTruthy();
  expect(attempts[1]).toBe(attempts[0]);
  await expect(composer.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
  await expect(input).toHaveValue('Ở cổng chính nhé');
  await input.press('Enter');
  await expect
    .poll(() => sentMessages.map((m) => m.text))
    .toEqual(['Hẹn bạn sáng mai', 'Ở cổng chính nhé']);
  expect(attempts[2]).not.toBe(attempts[0]);
});

test('chat preserves Vietnamese input replacements and waits for IME confirmation', async ({
  page,
}) => {
  const { sentMessages } = await prepare(page);
  await page.goto('/messages?conversation=direct-thread');
  const input = page.locator('.messenger-composer textarea');
  await input.fill('noi bạn');

  const replacement = await input.evaluate((textarea: HTMLTextAreaElement) => {
    textarea.setRangeText('ói', 1, 3, 'end');
    textarea.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: 'ói' }),
    );
    return { value: textarea.value, caret: textarea.selectionStart };
  });
  expect(replacement).toEqual({ value: 'nói bạn', caret: 3 });

  const message = 'nói bị lỗi vậy nè';
  await input.fill(message);
  for (const keyboardEvent of [{ isComposing: true }, { keyCode: 229 }]) {
    const allowed = await input.evaluate((textarea, init) => {
      return textarea.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init }),
      );
    }, keyboardEvent);
    expect(allowed).toBe(true);
  }
  await expect(input).toHaveValue(message);
  expect(sentMessages).toHaveLength(0);
  await input.press('Shift+Enter');
  await page.keyboard.insertText('Dòng thứ hai');
  await input.press('Enter');
  await expect
    .poll(() => sentMessages.map(({ text }) => text))
    .toEqual([`${message}\nDòng thứ hai`]);
  await expect(input).toHaveValue('');
});

test('quick chat loads the whole image inline without a bubble after retrying', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await prepare(page);
  const storagePath = `${providerUserId}/direct-thread/reference.png`;
  await page.route('**/v1/conversations/direct-thread/messages?*', (route) =>
    route.fulfill({
      json: {
        data: {
          items: [
            {
              id: 'chat-image',
              text: 'Lighting reference',
              type: 'image',
              senderId: providerUserId,
              senderName: 'Alex',
              createdAt: new Date().toISOString(),
              storagePath,
            },
          ],
          before: null,
        },
      },
    }),
  );
  await page.route('**/v1/conversation-messages/chat-image/file', (route) =>
    route.fulfill({ json: { data: { bucket: 'conversation-files', storagePath } } }),
  );
  let releaseImage!: () => void;
  const imageGate = new Promise<void>((resolve) => {
    releaseImage = resolve;
  });
  let attempts = 0;
  await page.route(`**/storage/v1/object/**/conversation-files/${storagePath}`, async (route) => {
    if (++attempts === 1) {
      await imageGate;
      return route.fulfill({ status: 403, json: { error: 'Access denied' } });
    }
    return route.fulfill({
      contentType: 'image/svg+xml',
      headers: { 'content-disposition': 'attachment; filename="reference.png"' },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><circle cx="200" cy="300" r="150" fill="teal"/></svg>',
    });
  });
  const downloads: string[] = [];
  page.on('download', (download) => downloads.push(download.suggestedFilename()));

  await page.goto('/about');
  await page.locator('button.floating-chat').click();
  const chat = page.locator('#quick-chat');
  await chat.getByRole('link', { name: 'Alex', exact: true }).click();
  const message = chat.locator('.messenger-message').filter({ hasText: 'Lighting reference' });
  try {
    await expect(message.getByRole('status')).toHaveText('Loading image…');
  } finally {
    releaseImage();
  }
  await expect(message.getByRole('alert')).toContainText('Could not display the image.');
  await expect(message.getByRole('alert')).toContainText('You do not have permission');
  await message.getByRole('button', { name: 'Try again' }).click();
  const image = message.getByRole('img', { name: 'Image attached' });
  await expect(image).toBeVisible();
  await expect(image).toHaveJSProperty('naturalWidth', 400);
  expect((await image.boundingBox())!.height).toBeLessThanOrEqual(176);
  await expect(image).toHaveCSS('border-top-left-radius', /^[1-9][\d.]*px$/);
  await expect(message.locator('.messenger-image')).toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)',
  );
  const bounds = await image.evaluate((img) => {
    const { width, height } = img.getBoundingClientRect();
    return {
      insideBubble: Boolean(img.closest('.messenger-bubble')),
      insideControl: Boolean(img.closest('button, a')),
      keepsAspectRatio: Math.abs(width * 1.5 - height) < 1,
    };
  });
  expect(bounds).toEqual({ insideBubble: false, insideControl: false, keepsAspectRatio: true });
  await expect(message.locator('.messenger-bubble')).toHaveText('Lighting reference');
  await message.locator('.inline-image-open').click();
  const viewer = page.locator('dialog.photo-viewer');
  await expect(viewer).toBeVisible();
  const imagePane = viewer.locator('.photo-viewer-pan img');
  const initial = (await imagePane.boundingBox())!.width;
  await imagePane.hover();
  await page.mouse.wheel(0, -350);
  await expect
    .poll(async () => (await imagePane.boundingBox())!.width)
    .toBeGreaterThan(initial * 1.9);
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(chat).toBeVisible();
  expect(attempts).toBe(2);
  expect(downloads).toEqual([]);
});

test('the composer previews an image through upload retry and while sending', async ({ page }) => {
  await prepare(page);
  let releaseUpload!: () => void;
  const uploadGate = new Promise<void>((resolve) => {
    releaseUpload = resolve;
  });
  let attempts = 0;
  await page.route('**/v1/uploads?*', async (route) => {
    if (++attempts === 1) {
      await uploadGate;
      return route.fulfill({ status: 503, json: {} });
    }
    return route.fulfill({ json: { data: { storagePath: 'fixture/reference.webp' } } });
  });
  await page.goto('/messages?conversation=direct-thread');
  const composer = page.locator('.messenger-composer');
  const input = composer.locator('input[type=file]');
  const image = {
    name: 'reference.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVp0AAAAASUVORK5CYII=',
      'base64',
    ),
  };
  await input.setInputFiles(image);
  try {
    await expect(
      composer.getByRole('status').filter({ hasText: 'Uploading image…' }),
    ).toBeVisible();
    await expect(composer.getByRole('img', { name: 'Image attached' })).toHaveJSProperty(
      'naturalWidth',
      1,
    );
    await expect(composer.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  } finally {
    releaseUpload();
  }
  await expect(composer.getByRole('alert')).toContainText('Could not upload the image.');
  await composer.getByRole('button', { name: 'Try again' }).click();
  await expect(
    composer.getByRole('status').filter({ hasText: 'Reference image added' }),
  ).toBeVisible();
  let releaseSend!: () => void;
  const sendGate = new Promise<void>((resolve) => {
    releaseSend = resolve;
  });
  await page.route('**/v1/conversations/direct-thread/messages', async (route) => {
    await sendGate;
    const body = route.request().postDataJSON();
    expect(body.storagePath).toBe('fixture/reference.webp');
    return route.fulfill({
      json: {
        data: {
          ...body,
          id: 'uploaded-image',
          type: 'image',
          senderId: clientId,
          createdAt: new Date().toISOString(),
        },
      },
    });
  });
  let reloads = 0;
  await page.route('**/v1/conversations/direct-thread/messages?*', (route) => {
    reloads++;
    return route.fallback();
  });
  await page.route('**/v1/conversation-messages/uploaded-image/file', (route) =>
    route.fulfill({
      json: { data: { bucket: 'conversation-files', storagePath: 'fixture/reference.webp' } },
    }),
  );
  await page.route('**/storage/v1/object/**/conversation-files/fixture/reference.webp', (route) =>
    route.fulfill({ body: image.buffer, contentType: image.mimeType }),
  );
  const pending = page.locator('.messenger-history .messenger-message.is-own');
  try {
    await composer.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(pending.getByRole('img', { name: 'Image attached' })).toHaveJSProperty(
      'naturalWidth',
      1,
    );
    await expect(pending.locator('.messenger-bubble')).toHaveCount(0);
  } finally {
    releaseSend();
  }
  await expect(pending.getByRole('img', { name: 'Image attached' })).toHaveJSProperty(
    'naturalWidth',
    1,
  );
  await expect(pending.locator('.inline-image-open')).toHaveCount(1);
  await expect(pending.locator('time')).toContainText('Sent');
  expect(reloads).toBe(0);
});

for (const view of ['inbox', 'quick chat'] as const) {
  test(`an expired session in ${view} offers sign-in and restores chat access`, async ({
    page,
  }) => {
    const { session } = await prepare(page);
    let expired = true;
    await page.route('**/v1/conversations?scope=direct', (route) =>
      expired
        ? route.fulfill({
            status: 401,
            json: {
              error: {
                code: 'UNAUTHORIZED',
                message: 'invalid_session',
                details: [{ reason: 'invalid_session' }],
              },
            },
          })
        : route.fallback(),
    );
    await page.route('**/auth/v1/token?grant_type=password', (route) => {
      expired = false;
      return route.fulfill({ json: session });
    });
    const compact = view === 'quick chat';
    if (compact) await page.setViewportSize({ width: 375, height: 800 });
    const returnPath = compact ? '/about' : '/messages?conversation=direct-thread';
    await page.goto(returnPath);
    if (compact) await page.locator('button.floating-chat').click();
    const signIn = page.getByRole('link', { name: 'Sign in again', exact: true });
    await expect(signIn).toBeVisible();
    await expect(page.getByText('Your session has expired.')).toHaveCount(0);
    await signIn.click();
    await expect(page).toHaveURL(/\/auth\?reauth=1/);
    await expect(page.locator('#quick-chat')).toBeHidden();
    await page.getByLabel(/^Email/).fill('chat@example.test');
    await page.getByLabel(/^Password/).fill('fixture-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(returnPath);
    if (compact) await page.locator('#quick-chat').getByRole('link', { name: 'Alex' }).click();
    await expect(page.getByRole('heading', { name: 'Alex', exact: true })).toBeVisible();
  });
}

test('chat quietly renews a rejected session before showing the inbox', async ({ page }) => {
  const { session } = await prepare(page);
  const refreshedToken = session.access_token.replace(/\.test-signature$/, '.refreshed-signature');
  await page.route('**/auth/v1/token?grant_type=refresh_token', (route) =>
    route.fulfill({ json: { ...session, access_token: refreshedToken } }),
  );
  await page.route('**/v1/conversations?scope=direct', (route) =>
    route.request().headers().authorization === `Bearer ${refreshedToken}`
      ? route.fallback()
      : route.fulfill({
          status: 401,
          json: {
            error: {
              code: 'UNAUTHORIZED',
              message: 'invalid_session',
              details: [{ reason: 'invalid_session' }],
            },
          },
        }),
  );
  await page.goto('/messages?conversation=direct-thread');
  await expect(page.getByRole('heading', { name: 'Alex', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in again' })).toHaveCount(0);
});

test('Froom appears in the personal inbox with its own avatar and conversation', async ({
  page,
}) => {
  await prepare(page, 'provider', false, true);
  await page.goto('/messages?tab=studio');
  const froom = page.getByRole('button', { name: /^Froom/ });
  await expect(froom).toHaveCount(0);
  await page.getByRole('button', { name: 'Work groups', exact: true }).click();
  await expect(froom).toHaveCount(0);
  await page.getByRole('button', { name: 'Personal', exact: true }).click();
  await expect(froom.locator('.assistant-avatar-badge')).toHaveText('F');
  await froom.click();
  const thread = page.getByRole('region', { name: 'Froom' });
  await expect(thread.getByRole('heading', { name: 'Froom', exact: true })).toBeVisible();
  await expect(thread).toContainText('Hi, I’m Froom!');
});

test('the personal inbox keeps Froom first across activity and reload', async ({ page }) => {
  await prepare(page);
  await page.route('**/v1/conversations?scope=direct', (route) =>
    route.fulfill({
      json: {
        data: [
          {
            id: 'older-peer',
            clientId,
            providerName: 'Alex',
            latestMessageAt: '2025-01-01T00:00:00Z',
          },
          {
            id: 'newer-peer',
            clientId,
            providerName: 'Taylor',
            latestMessageAt: '2026-01-01T00:00:00Z',
          },
        ],
      },
    }),
  );
  await page.route('**/v1/assistant/chat', (route) =>
    route.fulfill({ json: { data: { reply: 'I can help.', sources: [], model: 'fixture' } } }),
  );

  await page.goto('/messages');
  const rows = page.locator('.messenger-conversations .messenger-conversation-name');
  await expect(rows).toHaveText([/^Froom/, 'Taylor', 'Alex']);
  const froom = page.getByRole('button', { name: /^Froom/ });
  await expect(froom).toHaveCSS('border-top-width', '0px');
  await expect(froom).toHaveCSS('background-image', /^linear-gradient/);
  await froom.click();
  const thread = page.getByRole('region', { name: 'Froom' });
  await thread.getByRole('textbox').fill('How do I book?');
  await thread.getByRole('button', { name: 'Send' }).click();
  await expect(thread).toContainText('I can help.');
  await expect(rows).toHaveText([/^Froom/, 'Taylor', 'Alex']);
  await page.reload();
  await expect(rows).toHaveText([/^Froom/, 'Taylor', 'Alex']);
  await froom.click();
  await thread.getByRole('button', { name: 'New conversation' }).click();
  await expect(rows).toHaveText([/^Froom/, 'Taylor', 'Alex']);
});

test('quick chat and the full inbox reuse recently loaded message history', async ({ page }) => {
  const { directMessages } = await prepare(page, 'client', true);
  const earlierMessage = { ...directMessages[0], id: 'earlier', text: 'An earlier message' };
  const now = Date.now();
  await page.clock.setFixedTime(now);
  await page.routeWebSocket('**/realtime/v1/websocket*', (socket) => {
    void socket.close();
  });
  await page.route('**/v1/conversations/direct-thread/messages?*', (route) => {
    const before = new URL(route.request().url()).searchParams.get('before');
    return route.fulfill({
      json: {
        data: before
          ? { items: [earlierMessage], before: null }
          : { items: directMessages, before: earlierMessage.id },
      },
    });
  });
  const requests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/v1/conversations')) requests.push(path);
  });

  await page.goto('/home');
  const launcher = page.locator('.floating-chat');
  const quickChat = page.locator('#quick-chat');
  await launcher.click();
  await quickChat.getByRole('link', { name: 'Alex' }).click();
  const history = page.getByRole('log');
  await expect(history).toContainText(service.name);
  await history.getByRole('button', { name: 'Load earlier messages' }).click();
  await expect(history).toContainText(earlierMessage.text);
  await expect(
    quickChat.getByRole('button', { name: 'View private quote or book a shoot' }),
  ).toBeVisible();

  await quickChat.getByRole('button', { name: 'Close', exact: true }).click();
  await launcher.click();
  await expect(history).toContainText(earlierMessage.text);
  await quickChat.getByRole('link', { name: 'Open full inbox' }).click();
  await expect(page).toHaveURL(/\/messages\?conversation=direct-thread$/);
  await expect(history).toContainText(earlierMessage.text);
  await expect(history.locator('.loading')).toHaveCount(0);
  expect(requests.toSorted()).toEqual([
    '/v1/conversations',
    '/v1/conversations/direct-thread/messages',
    '/v1/conversations/direct-thread/messages',
    '/v1/conversations/direct-thread/quotes',
  ]);
});

test('project messages use the shared quick chat and Messages inbox with the same draft', async ({
  page,
}) => {
  await prepare(page);
  await page.goto(`/projects/${projectId}`);
  await expect(
    page.locator('.project-workspace .page-heading').getByRole('button', { name: 'Messages' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Messages', exact: true }).click();
  await expect(page).toHaveURL(`/projects/${projectId}`);
  const mini = page.locator('#quick-chat');
  await expect(mini).toBeVisible();
  await mini.getByRole('button', { name: 'Work groups' }).click();
  await mini.getByRole('link', { name: /City portraits/ }).click();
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
  let finishSend!: () => void;
  const pendingSend = new Promise<void>((resolve) => {
    finishSend = resolve;
  });
  await page.route('**/v1/conversations/direct-thread/messages*', async (route) => {
    if (route.request().method() === 'POST') await pendingSend;
    await route.fallback();
  });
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
  try {
    await expect(options.getByRole('status').filter({ hasText: 'Sending…' })).toBeVisible();
    await expect(options.getByRole('button', { name: 'Send package' })).toBeDisabled();
  } finally {
    finishSend();
  }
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

for (const fromProject of [false, true])
  test(
    fromProject
      ? 'a customer carries a project into chat booking without a slot'
      : 'a customer carries an availability inquiry into the booking form in Vietnam time',
    async ({ page }) => {
      await prepare(page, 'client');
      await page.route(`**/v1/photographers/${photographerId}`, (route) =>
        route.fulfill({
          json: {
            data: {
              provider: {
                id: photographerId,
                type: 'photographer',
                displayName: 'Alex',
                genres: ['portrait'],
                styles: [],
                bio: '',
                city: 'Hà Nội',
                ratingAvg: null,
                reviewCount: 0,
                priceFrom: null,
              },
              portfolios: [],
              services: [service],
              reviews: [],
            },
          },
        }),
      );
      await page.route('**/v1/photographers/*/availability*', (route) =>
        route.fulfill({
          json: {
            data: {
              availabilityPublic: true,
              slots: [
                {
                  start: '2039-12-30T02:00:00Z',
                  end: '2039-12-30T04:00:00Z',
                  available: true,
                  availablePhotographers: 1,
                },
                {
                  start: '2039-12-31T02:00:00Z',
                  end: '2039-12-31T04:00:00Z',
                  available: false,
                  availablePhotographers: 0,
                },
                {
                  start: '2040-01-01T01:00:00Z',
                  end: '2040-01-01T02:00:00Z',
                  available: true,
                  availablePhotographers: 1,
                },
                {
                  start: '2040-01-01T02:00:00Z',
                  end: '2040-01-01T03:00:00Z',
                  available: false,
                  availablePhotographers: 0,
                },
                {
                  start: '2040-01-01T03:00:00Z',
                  end: '2040-01-01T05:00:00Z',
                  available: true,
                  availablePhotographers: 1,
                },
              ],
            },
          },
        }),
      );
      await page.route('**/v1/conversations', (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({ json: { data: { id: 'direct-thread' } } })
          : route.fallback(),
      );
      if (fromProject) {
        const project = {
          id: projectId,
          ownerId: clientId,
          title: 'Winter sun',
          idea: 'Morning light',
        };
        await page.route('**/v1/creative-projects/' + projectId, (route) =>
          route.fulfill({ json: { data: project } }),
        );
        await page.route('**/v1/creative-projects', (route) =>
          route.fulfill({ json: { data: [project] } }),
        );
      }
      await page.goto(
        '/providers/photographer/' + photographerId + (fromProject ? '?project=' + projectId : ''),
      );
      if (!fromProject) {
        const days = page.locator('.availability-dates button');
        await expect(days).toHaveCount(3);
        await expect(days.nth(1)).toBeDisabled();
        await days.last().click();
        const slots = page.locator('.availability-slot');
        await expect(slots.nth(1)).toBeDisabled();
        await slots.last().press('Enter');
        await expect(slots.last()).toHaveAttribute('aria-pressed', 'true');
        await expect(page.getByRole('button', { name: 'Ask about this time' })).toHaveCount(1);
        await expect(page.locator('#quick-chat')).not.toBeVisible();
      }
      await page
        .getByRole('button', { name: fromProject ? 'Contact' : 'Ask about this time', exact: true })
        .first()
        .click();
      const chat = page.locator('#quick-chat');
      await expect(chat.locator('textarea')).toHaveValue(fromProject ? /Hello Alex/ : /10:00/);
      await chat.getByRole('button', { name: 'Create brief and book' }).click();
      await page
        .getByRole('dialog', { name: 'Book a shoot' })
        .locator('.list-row')
        .filter({ hasText: service.name })
        .getByRole('button')
        .click();
      if (fromProject) {
        await expect(
          page
            .getByRole('dialog', { name: 'Create brief and book' })
            .locator('input[value="Winter sun"]'),
        ).toBeVisible();
        return;
      }
      await expect(
        page
          .getByRole('dialog', { name: 'Create brief and book' })
          .getByLabel('Starts', { exact: true }),
      ).toHaveValue('01/01/2040 10:00');
    },
  );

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
  await expect(quickAction.locator('.messenger-quote-dot')).toBeVisible();
  await quickAction.click();
  const options = page.getByRole('dialog', { name: 'Book a shoot' });
  await expect(options.getByRole('button', { name: 'Create private quote' })).toHaveCount(0);
  await expect(options.getByRole('button', { name: 'Send package' })).toHaveCount(0);
  const booking = page.getByRole('dialog', { name: 'Create brief and book' });
  await options.locator('.list-row').filter({ hasText: service.name }).getByRole('button').click();
  await expect(booking.getByRole('heading', { name: service.name, exact: true })).toBeVisible();
  await booking.getByRole('button', { name: 'Back' }).click();
  await options
    .locator('.list-row')
    .filter({ hasText: 'Custom portraits' })
    .getByRole('button')
    .click();
  await expect(
    booking.getByRole('heading', { name: 'Custom portraits', exact: true }),
  ).toBeVisible();
  await booking.getByLabel(/^Project name/).fill('Portraits next year');
  await booking.getByLabel(/^Concept/).fill('Outdoor headshots');
  await booking.getByLabel('Starts', { exact: true }).fill('2040-01-01T10:00');
  await booking.getByRole('button', { name: 'Send booking invitation' }).click();
  await page.getByRole('button', { name: 'Lock team and create booking' }).click();
  await expect.poll(() => bookingRequests.length).toBe(1);
  expect(bookingRequests[0]).toMatchObject({ quoteId });
  await expect(page).toHaveURL(/\/about$/);
  await expect(booking.locator('form [role="alert"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(booking).toBeHidden();
  await expect(chat).toBeVisible();
  await expect(quickAction).toBeFocused();
  await expect(quickAction.locator('.messenger-quote-dot')).toHaveCount(0);
  await expect(input).toHaveValue('My draft');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('a confirmed booking request appears in chat with a link even when Realtime is unavailable', async ({
  page,
}) => {
  const { directMessages } = await prepare(page, 'client');
  await page.routeWebSocket('**/realtime/v1/websocket*', (socket) => {
    void socket.close();
  });
  await page.route('**/v1/creative-projects', (route) =>
    route.fulfill({ status: 503, contentType: 'text/plain', body: 'unavailable' }),
  );
  await page.route('**/v1/booking-requests', async (route) => {
    directMessages.push({
      id: 'booking-invitation',
      type: 'system',
      senderId: clientId,
      senderName: 'Client',
      text: 'booking_requested',
      createdAt: new Date().toISOString(),
      bookingId,
      bookingServiceName: service.name,
    });
    await route.fulfill({ json: { data: { id: bookingId, projectId } } });
  });
  await page.goto('/messages?conversation=direct-thread');
  await page.locator('.messenger-quick-action').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Book a shoot' }).click();
  const booking = page.getByRole('dialog', { name: 'Create brief and book' });
  await expect(booking.getByText(/Could not load existing projects/)).toBeVisible();
  await booking.getByLabel(/^Project name/).fill('Portrait shoot');
  await booking.getByLabel(/^Concept/).fill('Natural light');
  await booking.getByLabel('Starts', { exact: true }).fill('2040-01-01T10:00');
  await booking.getByRole('button', { name: 'Send booking invitation' }).click();
  await page.getByRole('button', { name: 'Lock team and create booking' }).click();
  await expect(booking).toBeHidden();
  await expect(page).toHaveURL(/\/messages\?conversation=direct-thread$/);
  await expect(page.getByText('Booking invitation sent.')).toBeVisible();
  const history = page.getByRole('log');
  await expect(history.getByText('Booking invitation', { exact: true })).toBeVisible();
  await expect(history.getByRole('link', { name: 'View booking' })).toHaveAttribute(
    'href',
    `/bookings/${bookingId}`,
  );
});
