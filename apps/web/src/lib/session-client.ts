import type { SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';
import { hotSingleton } from './hot-singleton';

const url = env.VITE_SUPABASE_URL;
const key = env.VITE_SUPABASE_ANON_KEY;
export const authConfigured = Boolean(url && key);
// Match Supabase's default key so public visits do not need the Auth or Realtime modules.
export const sessionKey = url ? 'sb-' + new URL(url).hostname.split('.')[0] + '-auth-token' : '';
export function hasSessionHint() {
  if (!authConfigured) return false;
  try {
    return Boolean(
      window.localStorage.getItem(sessionKey) ||
      window.sessionStorage.getItem('frameroom.auth.active') ||
      /(?:^#|&)(?:access_token|refresh_token|error_description)=/.test(window.location.hash) ||
      new URLSearchParams(window.location.search).has('code'),
    );
  } catch {
    // Storage may be blocked. Let the SDK handle its own in-memory fallback.
    return true;
  }
}

type Runtime = { client: SupabaseClient | null; pending?: Promise<SupabaseClient> };
const runtime = hotSingleton<Runtime>(import.meta.hot?.data, 'session-runtime', () => ({
  client: null,
}));
export let supabase = runtime.client;
export async function loadSessionClient() {
  if (!url || !key) return null;
  if (supabase) return supabase;
  runtime.pending ??= import('@supabase/supabase-js')
    .then(({ createClient }) => {
      runtime.client ??= createClient(url, key, { storage: { useNewHostname: true } });
      return runtime.client;
    })
    .finally(() => {
      runtime.pending = undefined;
    });
  supabase = await runtime.pending;
  return supabase;
}

// Only avatars and profile covers are public assets. Portfolio photos use the media API.
export function profileImageUrl(bucket: 'avatars' | 'profile-covers', path?: string | null) {
  if (!path) return undefined;
  if (path.startsWith('blob:')) return path;
  if (!url) return undefined;
  const parts = path.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) return undefined;
  return (
    url.replace(/\/+$/, '') +
    '/storage/v1/object/public/' +
    bucket +
    '/' +
    parts.map(encodeURIComponent).join('/')
  );
}
