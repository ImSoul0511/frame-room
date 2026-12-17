import { Suspense } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeSwitcher } from './ThemeSwitcher';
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
  return (
    <div className="admin-workspace">
      <a className="skip-link" href="#main">
        {t.discovery.skip}
      </a>
      <header>
        <div className="admin-toolbar row between wrap">
          <strong>FrameRoom</strong>
          <div className="row wrap">
            <span>{profile?.displayName}</span>
            <ThemeSwitcher />
            <LanguageSwitcher compact />
            <Action secondary pending={logout.isPending} onClick={() => logout.mutate()}>
              {t.logout}
            </Action>
          </div>
        </div>
        <Feedback error={logout.error} />
        <div className="row wrap">
          <h1>{admin.workspace}</h1>
          <span className="admin-role">{canManage ? admin.fullAccess : admin.viewOnly}</span>
        </div>
        <p className="muted">{canManage ? admin.fullHint : admin.viewHint}</p>
        <nav aria-label={admin.workspace}>
          <NavLink to="/admin" end>
            {admin.title}
          </NavLink>
          <NavLink to="/admin/booking-completions">{admin.completions}</NavLink>
          {canManage && <NavLink to="/admin/accounts">{admin.accounts}</NavLink>}
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<p role="status">{t.pending}</p>}>
          <Outlet context={{ canManage }} />
        </Suspense>
      </main>
    </div>
  );
}
