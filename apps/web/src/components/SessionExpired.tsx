import { Link, useLocation } from 'react-router-dom';
import { useStrings } from '../lib/i18n';

export function SessionExpired() {
  const t = useStrings();
  const { pathname, search } = useLocation();
  const query = new URLSearchParams({ reauth: '1', next: pathname + search });

  return (
    <div className="notice" role="status">
      <Link className="text-button" to={`/auth?${query}`}>
        {t.signInAgain}
      </Link>
    </div>
  );
}
