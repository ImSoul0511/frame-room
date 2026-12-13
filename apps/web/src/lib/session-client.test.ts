import { afterEach, it, expect, vi } from 'vitest';
vi.mock('./env', () => ({
  env: { VITE_SUPABASE_URL: 'https://frame.example.test/', VITE_SUPABASE_ANON_KEY: 'dummy' },
}));
const create = vi.hoisted(() => vi.fn(() => ({})));
vi.mock('@supabase/supabase-js', () => ({ createClient: create }));
import { hasSessionHint, loadSessionClient, profileImageUrl, sessionKey } from './session-client';
afterEach(() => {
  vi.unstubAllGlobals();
});
it('keeps public covers and avatars independent of the session client', () => {
  expect(profileImageUrl('profile-covers', 'user/a b.webp')).toBe(
    'https://frame.example.test/storage/v1/object/public/profile-covers/user/a%20b.webp',
  );
  expect(profileImageUrl('avatars', 'blob:preview')).toBe('blob:preview');
  expect(profileImageUrl('avatars', 'a/../image.png')).toBeUndefined();
  expect(create).not.toHaveBeenCalled();
});
it('detects stored sessions, recovery and cross-tab changes without parsing credentials', () => {
  const storage = new Map<string, string>();
  const win = {
    localStorage: { getItem: (key: string) => storage.get(key) },
    sessionStorage: { getItem: (key: string) => storage.get(key) },
    location: { hash: '', search: '' },
  };
  vi.stubGlobal('window', win);
  expect(hasSessionHint()).toBe(false);
  expect(sessionKey).toBe('sb-frame-auth-token');
  storage.set(sessionKey, 'existing');
  expect(hasSessionHint()).toBe(true);
  storage.clear();
  storage.set('frameroom.auth.active', 'true');
  expect(hasSessionHint()).toBe(true);
  storage.clear();
  win.location.hash = '#access_token=test';
  expect(hasSessionHint()).toBe(true);
  win.location.hash = '';
  win.location.search = '?code=abc';
  expect(hasSessionHint()).toBe(true);
});
it('coalesces concurrent requests for one SDK instance', async () => {
  const [first, second] = await Promise.all([loadSessionClient(), loadSessionClient()]);
  expect(first).toBe(second);
  expect(create).toHaveBeenCalledTimes(1);
});
