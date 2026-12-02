import { useSyncExternalStore } from 'react';
import { optimisticCache } from '../lib/query-client';
import { useStrings } from '../lib/i18n';

export function OptimisticStatus() {
  const t = useStrings();
  const state = useSyncExternalStore(optimisticCache.subscribe, optimisticCache.getSnapshot);
  if (!state.pending && !state.error) return null;
  return (
    <aside className="sync-status" aria-label={t.sync.label}>
      {state.pending > 0 ? <p role="status">{t.sync.pending}</p> : null}
      {state.error ? (
        <div role="alert">
          <p>
            {t.sync.failed} {state.error.message}
          </p>
          <button type="button" className="text-button" onClick={optimisticCache.dismissError}>
            {t.sync.dismiss}
          </button>
        </div>
      ) : null}
    </aside>
  );
}
