import { Link, NavLink, useLocation, useSearchParams } from 'react-router-dom';
import { useStrings } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { accountDestination, isPersonalWorkspacePath } from '../lib/auth-navigation';

export function PrimaryNavigation() {
  const t = useStrings();
  const { profile } = useAuth();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const project = params.get('project');
  const destination = (path: string) =>
    `${path}${project ? `?project=${encodeURIComponent(project)}` : ''}`;
  const inWorkspace = Boolean(profile) && isPersonalWorkspacePath(pathname);

  return (
    <nav className="top-navigation primary-navigation" aria-label={t.curation.mainNavigation}>
      <NavLink to={destination('/home')} end>
        {t.curation.home}
      </NavLink>
      <NavLink to={destination('/explore')}>{t.curation.explore}</NavLink>
      <Link
        to={profile ? accountDestination(profile.roles) : '/auth'}
        className={inWorkspace ? 'active' : undefined}
        aria-current={inWorkspace ? 'location' : undefined}
      >
        {t.curation.yourWorkspace}
      </Link>
      <NavLink to="/about">{t.curation.about}</NavLink>
    </nav>
  );
}
