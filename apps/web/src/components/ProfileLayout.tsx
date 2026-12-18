import { useLayoutEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useStrings } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { hasStudioAccess, isPersonalWorkspacePath } from '../lib/auth-navigation';
import { useTask } from '../lib/hooks';
import { Feedback } from './ui';

export function ProfileLayout() {
  const t = useStrings();
  const { profile, signOut } = useAuth();
  const professional = hasStudioAccess(profile?.roles);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const logout = useTask(async () => {
    await signOut();
    navigate('/home');
  });
  const rail = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = rail.current;
    const active = nav?.querySelector('a[aria-current="page"]');
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;

    const viewport = nav.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.left < viewport.left) nav.scrollLeft += item.left - viewport.left - 5;
    else if (item.right > viewport.right) nav.scrollLeft += item.right - viewport.right + 5;
  }, [pathname]);

  if (!isPersonalWorkspacePath(pathname) || pathname === '/portfolio/new') return <Outlet />;

  return (
    <section
      className="profile-workspace photographer-workspace"
      aria-label={t.curation.yourWorkspace}
    >
      <aside className="photographer-account-sidebar">
        <nav ref={rail} className="photographer-account-nav" aria-label={t.curation.yourWorkspace}>
          <NavLink to="/profile">{t.design.profile}</NavLink>
          {professional && <NavLink to="/studio">{t.nav.studio}</NavLink>}
          <NavLink to="/bookings">{t.workspaceUi.bookings}</NavLink>
          <NavLink to="/projects">{t.project.title}</NavLink>
          {professional && <NavLink to="/portfolio">{t.workspaceUi.portfolioNav}</NavLink>}
          {profile?.roles.includes('photographer') && (
            <NavLink to="/service-packages">{t.workspaceUi.personalPackages}</NavLink>
          )}
          <NavLink to="/notifications">{t.workspaceUi.notifications}</NavLink>
          <NavLink to="/settings">{t.workspaceUi.settings}</NavLink>
          <div className="photographer-logout-box">
            <button
              className="text-button"
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
            >
              {logout.isPending ? t.pending : t.logout}
            </button>
          </div>
        </nav>
        <Feedback error={logout.error} />
      </aside>
      <div className="photographer-account-content">
        <Outlet />
      </div>
    </section>
  );
}
