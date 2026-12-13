import { test, type Page } from '@playwright/test';

export async function mockSession(page: Page, actorId: string) {
  const projectUrl = process.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
  test.skip(!projectUrl, 'Requires public Auth configuration; all requests use isolated fixtures.');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: actorId,
    email: 'account@example.test',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email' },
    user_metadata: { registration_role: 'client' },
    created_at: new Date().toISOString(),
    email_confirmed_at: new Date().toISOString(),
  };
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: actorId, aud: 'authenticated', exp: now + 3600, iat: now })}.fixture`;
  await page.addInitScript(
    ({ key, session }) => {
      localStorage.setItem('frameroom.language', 'vi');
      localStorage.setItem(key, JSON.stringify(session));
    },
    {
      key: `sb-${new URL(projectUrl!).hostname.split('.')[0]}-auth-token`,
      session: {
        access_token: token,
        refresh_token: 'fixture',
        token_type: 'bearer',
        expires_at: now + 3600,
        expires_in: 3600,
        user,
      },
    },
  );
  await page.route(`${projectUrl}/**`, (route) => route.fulfill({ json: user }));
}
