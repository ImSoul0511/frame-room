import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { readTabDraft, writeTabDraft } from './tab-draft';
import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Profile } from '@frameroom/shared';
import { Navigate, useLocation } from 'react-router-dom';
import { api, isServiceUnavailable, isUnauthorized, RequestError, supabase } from './api';
import { useStrings } from '../lib/i18n';
import { SessionExpired } from '../components/SessionExpired';
import { hotSingleton } from './hot-singleton';
import { authConfigured, hasSessionHint, loadSessionClient, sessionKey } from './session-client';
import { optimisticCache } from './query-client';

type AuthState = {
  session: Session | null;
  profile: Profile | undefined;
  loading: boolean;
  profileLoading: boolean;
  interrupted: boolean;
  signOut: () => Promise<void>;
  profileError: Error | null;
  onboardingRequired: boolean;
  retryProfile: () => void;
};
const AuthContext = hotSingleton(import.meta.hot?.data, 'auth-context', () =>
  createContext<AuthState>({
    session: null,
    profile: undefined,
    loading: true,
    profileLoading: false,
    interrupted: false,
    signOut: async () => {},
    profileError: null,
    onboardingRequired: false,
    retryProfile: () => {},
  }),
);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const t = useStrings();
  const { pathname } = useLocation();
  const [active, setActive] = useState(() => Boolean(supabase) || hasSessionHint());
  const authRoute = ['/auth', '/auth/callback', '/reset-password', '/onboarding'].includes(
    pathname.toLowerCase().replace(/\/+$/, ''),
  );
  const needed = authConfigured && (active || authRoute);
  const [initialized, setInitialized] = useState(false);
  const [clientFailed, setClientFailed] = useState(false);
  const loading = needed && !initialized;
  const client = useQueryClient();
  const [interrupted, setInterrupted] = useState(false);
  const intentionalLogout = useRef(false);
  const previousUser = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!authConfigured || active) return;
    const detect = () => {
      if (hasSessionHint()) setActive(true);
    };
    const storage = (event: StorageEvent) => {
      if (event.key === sessionKey && event.newValue) setActive(true);
    };
    window.addEventListener('storage', storage);
    window.addEventListener('pageshow', detect);
    detect();
    return () => {
      window.removeEventListener('storage', storage);
      window.removeEventListener('pageshow', detect);
    };
  }, [active]);
  useEffect(() => {
    if (!needed || clientFailed) return;
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    void loadSessionClient()
      .then((sdk) => {
        if (disposed || !sdk) return;
        setActive(true);
        const { data } = sdk.auth.onAuthStateChange((_event, current) => {
          if (current) setInterrupted(false);
          else if (previousUser.current || readTabDraft('frameroom.auth.active', z.literal(true)))
            setInterrupted(!intentionalLogout.current);
          writeTabDraft('frameroom.auth.active', current ? true : undefined);
          if (previousUser.current !== current?.user.id) {
            optimisticCache.clear();
            client.clear();
          }
          previousUser.current = current?.user.id;
          setSession(current);
          setInitialized(true);
        });
        unsubscribe = () => data.subscription.unsubscribe();
      })
      .catch(() => {
        if (!disposed) setClientFailed(true);
      });
    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, [client, needed, clientFailed]);
  const profile = useQuery({
    queryKey: ['profile', session?.user.id],
    queryFn: ({ signal }) => api<Profile>('/v1/me', { signal }),
    enabled: Boolean(session),
    retry: false,
  });
  if (clientFailed && needed)
    return (
      <div className="narrow-page" role="alert">
        <p>{t.errors.network_unavailable}</p>
        <button type="button" className="button-link" onClick={() => setClientFailed(false)}>
          {t.retry}
        </button>
      </div>
    );
  return (
    <AuthContext.Provider
      value={{
        session,
        profile: profile.data,
        loading,
        interrupted,
        signOut: async () => {
          intentionalLogout.current = true;
          try {
            const result = await supabase?.auth.signOut({ scope: 'local' });
            if (result?.error) throw result.error;
            setInterrupted(false);
          } finally {
            intentionalLogout.current = false;
          }
        },
        profileLoading: profile.isPending && Boolean(session),
        profileError: profile.error,
        retryProfile: () => {
          void profile.refetch();
        },
        onboardingRequired:
          (profile.error instanceof RequestError && profile.error.reason === 'profile_required') ||
          Boolean(
            profile.data &&
            session?.user.user_metadata.registration_role === 'photographer' &&
            !profile.data.roles.includes('photographer'),
          ),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
export function RequireAuth({
  children,
  roles,
}: {
  children: ReactNode;
  roles?: readonly string[];
}) {
  const strings = useStrings();

  const auth = useAuth();
  const location = useLocation();
  if (auth.loading || auth.profileLoading)
    return (
      <p className="loading" role="status">
        {strings.pending}
      </p>
    );
  if (!auth.session)
    return (
      <Navigate
        to={`/auth?${auth.interrupted ? 'reauth=1&' : ''}next=${encodeURIComponent(location.pathname + location.search + location.hash)}`}
        replace
      />
    );
  if (auth.onboardingRequired)
    return (
      <Navigate
        to={`/onboarding?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`}
        replace
      />
    );
  if (isUnauthorized(auth.profileError)) return <SessionExpired />;
  if (auth.profileError && !(auth.profile && isServiceUnavailable(auth.profileError)))
    return (
      <div role="alert">
        <p>{auth.profileError.message}</p>
        <button type="button" className="button-link" onClick={auth.retryProfile}>
          {strings.retry}
        </button>
      </div>
    );
  if (roles && !roles.some((role) => auth.profile?.roles.includes(role)))
    return <p role="alert">{strings.errors.forbidden}</p>;
  return children;
}
