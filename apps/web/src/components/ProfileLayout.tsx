import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useStrings } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { hasAdminAccess } from '../lib/auth-navigation';
import { useTask } from '../lib/hooks';
import { Feedback } from './ui';

export function ProfileLayout() {
  const t = useStrings();
  const { profile, signOut } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const logout = useTask(async () => {
    await signOut();
    navigate('/home');
  });
  {
    const isAccountPage = [
      '/profile',
      '/settings',
      '/notifications',
      '/studio',
      '/admin',
      '/bookings',
      '/projects',
      '/portfolio',
    ].some((path) => pathname === path || pathname.startsWith(`${path}/`));
    if (!isAccountPage || pathname === '/portfolio/new') return <Outlet />;
    return (
      <section className="profile-workspace photographer-workspace" aria-label={t.design.profile}>
        <aside className="photographer-account-sidebar">
          <nav className="photographer-account-nav" aria-label={t.design.profile}>
            <NavLink to="/profile">{t.design.profile}</NavLink>
            <NavLink to="/studio">{t.nav.studio}</NavLink>
            <NavLink to="/bookings">{t.workspaceUi.bookings}</NavLink>
            <NavLink to="/projects">{t.project.title}</NavLink>
            {profile?.roles.some(
              (role) => role === 'photographer' || role === 'studio_manager',
            ) && <NavLink to="/portfolio">{t.workspaceUi.portfolioNav}</NavLink>}
            <NavLink to="/notifications">{t.workspaceUi.notifications}</NavLink>
            <NavLink to="/settings">{t.workspaceUi.settings}</NavLink>
            {hasAdminAccess(profile?.roles) ? (
              <NavLink to="/admin">{t.admin.workspace}</NavLink>
            ) : null}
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
}
