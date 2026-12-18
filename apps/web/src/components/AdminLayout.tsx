import { Suspense } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeSwitcher } from './ThemeSwitcher';
import { UserAvatar } from './UserAvatar';
import { Action, Feedback } from './ui';
import './admin.css';

export function AdminLayout() {
  const t = useStrings();
  const { admin } = t;
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const logout = useTask(async () => {
    await signOut();
    navigate('/auth', { replace: true });
  });
  const canManage = profile?.roles.includes('system_admin') ?? false;
  const modules = [
    { to: '/admin', label: admin.title, icon: 'M4 5h16v14H4z M8 9h8 M8 13h5' },
    {
      to: '/admin/booking-completions',
      label: admin.completions,
      icon: 'M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5 M9 15l2 2 4-4',
    },
    ...(canManage
      ? [
          {
            to: '/admin/accounts',
            label: admin.accounts,
            icon: 'M12 3l7 3v5c0 4-3 7-7 10-4-3-7-6-7-10V6z M9 12l2 2 4-4',
          },
        ]
      : []),
  ];
  return (
    <div className="admin-workspace">
      <a className="skip-link" href="#main">
        {t.discovery.skip}
      </a>
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <span className="admin-brand-mark" aria-hidden="true">
            F.
          </span>
          <div>
            <strong>FrameRoom</strong>
            <span>{t.adminAuth.portal}</span>
          </div>
        </div>
        <nav aria-label={t.adminAuth.portal}>
          {modules.map(({ to, label, icon }) => (
            <NavLink key={to} to={to} end={to === '/admin'}>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={icon} />
              </svg>
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
      <header className="admin-topbar">
        <div className="admin-account" title={canManage ? admin.fullHint : admin.viewHint}>
          {profile && <UserAvatar name={profile.displayName} avatarPath={profile.avatarPath} />}
          <div>
            <strong>{profile?.displayName}</strong>
            <span className="admin-role">{canManage ? admin.fullAccess : admin.viewOnly}</span>
          </div>
        </div>
        <div className="admin-toolbar">
          <LanguageSwitcher compact />
          <ThemeSwitcher />
          <Action secondary pending={logout.isPending} onClick={() => logout.mutate()}>
            {t.logout}
          </Action>
        </div>
        {logout.error && (
          <div className="admin-topbar-feedback">
            <Feedback error={logout.error} />
          </div>
        )}
      </header>
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<p role="status">{t.pending}</p>}>
          <Outlet context={{ canManage }} />
        </Suspense>
      </main>
    </div>
  );
}
