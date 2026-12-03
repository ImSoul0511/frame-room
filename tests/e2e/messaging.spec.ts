import { expect, test, type Page } from '@playwright/test';

const clientId = '11111111-1111-4111-8111-111111111111';
const providerUserId = '22222222-2222-4222-8222-222222222222';
const photographerId = '01a21166-ebdf-7226-b434-e0878e6c77b3';
const serviceId = '33333333-3333-4333-8333-333333333333';
const quoteId = '44444444-4444-4444-8444-444444444444';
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

async function prepare(page: Page, side: 'client' | 'provider' = 'client', withQuote = false) {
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
    senderName: string;
    createdAt: string;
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
  const roomMessages: FixtureMessage[] = [];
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
    if (path === '/v1/conversations') data = [{ ...peer, id: 'direct-thread' }];
    if (path === '/v1/project-conversations')
      data = [
        {
          ...peer,
          id: 'project-room',
          bookingId: 'booking',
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
        : path === '/v1/shoot-rooms/project-room/messages'
          ? roomMessages
          : null;
    if (messages) {
      if (isPost) {
        const input = route.request().postDataJSON();
        if (messages === directMessages) sentMessages.push(input);
        messages.push({
          id: String(messages.length + 1),
          text: input.text,
          type: 'text',
          senderId: id,
          senderName: displayName,
          createdAt: new Date().toISOString(),
        });
      }
      data = { items: messages, before: null };
    }
    await route.fulfill({ json: { data } });
  });
  return { sentMessages, quotes, bookingRequests };
}

test('quick chat expands into the same project room and keeps its draft', async ({ page }) => {
  await prepare(page);
  await page.goto('/about');
  await page.locator('button.floating-chat').click();
  const mini = page.getByRole('dialog');
  await expect(mini.getByRole('link', { name: /Alex/ })).toBeVisible();
  await mini.locator('.inbox-filters button').nth(1).click();
  await mini.getByRole('link', { name: /City portraits/ }).click();
  await mini.getByRole('textbox').fill('See you at sunrise');
  await expect(page).toHaveURL(/\/about$/);
  await mini.locator('a.chat-icon').click();
  await expect(page).toHaveURL(/\/messages\?room=project-room$/);
  const input = page.getByRole('textbox').filter({ visible: true }).last();
  await expect(input).toHaveValue('See you at sunrise');
  await input.press('Enter');
  await expect(page.locator('.messenger-history')).toContainText('See you at sunrise');
  await page.setViewportSize({ width: 375, height: 800 });
  await page.locator('.messenger-back').click();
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

test('the customer can book from a received quote in compact chat without provider tools', async ({
  page,
}) => {
  const { bookingRequests } = await prepare(page, 'client', true);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/about');
  await page.locator('button.floating-chat').click();
  const chat = page.locator('#quick-chat');
  await chat.getByRole('link', { name: 'Alex' }).click();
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
  await booking.getByRole('button', { name: 'Request booking' }).click();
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
