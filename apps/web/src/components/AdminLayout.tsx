import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useStrings } from '../lib/i18n';
import './admin.css';

export function AdminLayout() {
  const { admin } = useStrings();
  const { profile } = useAuth();
  const canManage = profile?.roles.includes('system_admin') ?? false;
  return (
    <div className="admin-workspace">
      <header>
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
      <Outlet context={{ canManage }} />
    </div>
  );
}
