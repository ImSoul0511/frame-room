import { Link, useLocation } from 'react-router-dom';
import { useStrings } from '../lib/i18n';

export function SessionExpired() {
  const t = useStrings();
  const { pathname, search, hash } = useLocation();
  const query = new URLSearchParams({ reauth: '1', next: pathname + search + hash });

  return (
    <div className="notice" role="status">
      <span>{t.site.sessionInterrupted}</span>{' '}
      <Link className="text-button" to={`/auth?${query}`}>
        {t.signInAgain}
      </Link>
    </div>
  );
}
