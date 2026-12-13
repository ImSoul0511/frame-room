import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { lookupEmailSchema } from '@frameroom/shared';
import { ProviderLookup } from '../features/catalog/ProviderLookup';
import { useStrings } from '../lib/i18n';

export function UserSearch() {
  const location = useLocation();
  return <UserSearchForm key={`${location.pathname}${location.search}`} />;
}

function UserSearchForm() {
  const t = useStrings();
  const navigate = useNavigate();
  const location = useLocation();
  const [draft, setDraft] = useState(() =>
    location.pathname === '/explore' ? (new URLSearchParams(location.search).get('q') ?? '') : '',
  );
  return (
    <ProviderLookup
      label={t.discovery.userSearch}
      className="user-search"
      value={draft}
      onChange={setDraft}
    >
      {({ onChange, ...input }) => (
        <form
          role="search"
          aria-label={t.discovery.userSearch}
          onSubmit={(event) => {
            event.preventDefault();
            const query = draft.trim().replace(/^@/, '').trim();
            if (!query) return;
            const params = new URLSearchParams(
              location.pathname === '/explore' ? location.search : '',
            );
            if (params.get('mode') === 'style' && lookupEmailSchema.safeParse(query).success) {
              for (const key of ['mode', 'tag', 'tags', 'sort']) params.delete(key);
            }
            params.set('q', query);
            navigate(`/explore?${params}`);
          }}
        >
          <label htmlFor="user-search" className="sr-only">
            {t.discovery.userSearch}
          </label>
          <input
            {...input}
            id="user-search"
            type="search"
            placeholder={t.discovery.searchPhotographersPlaceholder}
            onChange={(event) => onChange(event.target.value)}
          />
          <button
            type="submit"
            aria-label={t.discovery.userSearch}
            disabled={!draft.trim().replace(/^@/, '').trim()}
          >
            <svg
              viewBox="0 0 24 24"
              width="19"
              height="19"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 5 5" />
            </svg>
          </button>
        </form>
      )}
    </ProviderLookup>
  );
}
