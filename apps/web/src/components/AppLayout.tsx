import { Outlet, Link, useLocation, useMatch, useNavigationType } from 'react-router-dom';
import { Suspense, useLayoutEffect, useRef } from 'react';
import { useAuth } from '../lib/auth';
import { hasStudioAccess } from '../lib/auth-navigation';
import { useStrings } from '../lib/i18n';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeSwitcher } from './ThemeSwitcher';
import { UserSearch } from './UserSearch';
import { NotificationBell } from './NotificationBell';
import { AccountMenu } from './AccountMenu';
import { PrimaryNavigation } from './PrimaryNavigation';
import { ScrollHeader } from './ScrollHeader';
import { ChatLauncher } from '../features/messaging/ChatLauncher';
import { MessagingRealtime } from '../features/messaging/MessagingRealtime';
import { DetailBack, PageFooter, ScrollToTop } from './PageNavigation';

const positions = new Map<string, number>();
export function AppLayout() {
  const t = useStrings();
  const { profile, session, loading } = useAuth();
  const { pathname, search, hash, key } = useLocation();
  const studioMatch = useMatch('/studio/:id/*');
  const canSwitch = hasStudioAccess(profile?.roles);
  const studioId = canSwitch ? studioMatch?.params.id : undefined;
  const action = useNavigationType();
  const previousPath = useRef(pathname);
  const authScreen = ['/auth', '/auth/callback', '/reset-password', '/onboarding'].includes(
    pathname,
  );
  const next = encodeURIComponent(pathname + search + hash);
  useLayoutEffect(() => {
    if (action !== 'POP' || hash || !positions.has(key)) return;
    const target = positions.get(key)!;
    const restore = () => {
      window.scrollTo({ top: target, behavior: 'instant' });
      if (window.scrollY >= target - 1) observer.disconnect();
    };
    const observer = new ResizeObserver(restore);
    observer.observe(document.body);
    const stop = () => observer.disconnect();
    window.addEventListener('pointerdown', stop);
    window.addEventListener('wheel', stop);
    const timer = setTimeout(stop, 2500);
    return () => {
      stop();
      clearTimeout(timer);
      window.removeEventListener('pointerdown', stop);
      window.removeEventListener('wheel', stop);
    };
  }, [key, action, hash]);
  useLayoutEffect(
    () => () => {
      if (positions.size >= 100) positions.delete(positions.keys().next().value!);
      positions.set(key, window.scrollY);
    },
    [key],
  );
  useLayoutEffect(() => {
    const changedPage = previousPath.current !== pathname;
    previousPath.current = pathname;
    if (changedPage && !hash && !(action === 'POP' && positions.has(key)))
      window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname, hash, action, key]);
  const content = (
    <div
      className={`app-layout ${pathname === '/messages' ? 'app-layout-messages' : ''}`}
      onClickCapture={(event) => {
        // Temporary cards are visible immediately, but have no server route yet.
        if ((event.target as Element).closest('a[aria-disabled="true"], a[href*="/pending-"]'))
          event.preventDefault();
      }}
    >
      <a className="skip-link" href="#main">
        {t.discovery.skip}
      </a>
      <div className="app-body">
        <div className="site-header">
          <div className="masthead">
            <Link
              className="brand"
              to={studioId ? `/studio/${studioId}` : '/home'}
              aria-label="FrameRoom"
            >
              <svg
                width="34"
                height="34"
                viewBox="0 0 34 34"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
                aria-hidden="true"
              >
                <path d="M1 11V1h10M23 1h10v10M33 23v10H23M11 33H1V23" />
                <circle cx="17" cy="17" r="8" />
                <circle cx="17" cy="17" r="3" />
              </svg>
              <span>
                FrameRoom<span className="brand-dot">.</span>
              </span>
            </Link>
            <div className="topbar-actions">
              <ThemeSwitcher />
              <LanguageSwitcher compact />
              {!authScreen && !studioId && <UserSearch />}
              {session && !studioId && <NotificationBell />}
              {session && studioId && (
                <Link className="personal-return" to="/profile">
                  {t.personalProfile}
                </Link>
              )}
              {session ? (
                <AccountMenu
                  canSwitch={canSwitch}
                  key={pathname}
                  studioId={studioId}
                  displayName={profile?.displayName ?? 'F'}
                  avatarPath={profile?.avatarPath}
                />
              ) : !loading && !authScreen ? (
                <div className="masthead-auth">
                  <Link to={`/auth?next=${next}`}>{t.login}</Link>
                  <Link className="button-link dark" to={`/auth?mode=signup&next=${next}`}>
                    {t.signup}
                  </Link>
                </div>
              ) : null}
            </div>
          </div>
        </div>
        {!studioId && (
          <ScrollHeader key={pathname} fixed={pathname === '/messages'}>
            <div className="navigation-sticky">
              <div className="navigation-bar">
                <PrimaryNavigation key={pathname} />
              </div>
            </div>
          </ScrollHeader>
        )}
        <main id="main" className="main-content">
          {!studioId && <DetailBack />}
          <Suspense
            fallback={
              <p className="loading" role="status">
                {t.pending}
              </p>
            }
          >
            <Outlet />
          </Suspense>
        </main>
        {pathname !== '/messages' && !studioId && (
          <>
            <ScrollToTop />
            {(!authScreen ||
              (pathname === '/auth' && new URLSearchParams(search).get('reauth') === '1')) && (
              <ChatLauncher key={session?.user.id ?? 'guest'} />
            )}
            <PageFooter />
          </>
        )}
      </div>
    </div>
  );
  return (
    <MessagingRealtime userId={profile ? session?.user.id : undefined}>{content}</MessagingRealtime>
  );
}
