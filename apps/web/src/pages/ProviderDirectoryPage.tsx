import { useVisible } from '../features/catalog/use-visible';
import { SearchPagination } from '../features/catalog/SearchPagination';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { genres, maxEmailLength, type Provider } from '@frameroom/shared';
import { api } from '../lib/api';
import { useStrings } from '../lib/i18n';
import { Action, QueryState, Select } from '../components/ui';
import { ProviderCard } from '../features/catalog/ProviderCard';
import { ProvinceSelect } from '../features/catalog/ProvinceSelect';
import { ProviderLookup } from '../features/catalog/ProviderLookup';
import { PackageFilters, usePackageFilters } from '../features/catalog/PackageFilters';
import { providerTerm } from '../features/catalog/provider-search';

export function ProviderDirectoryPage({ type }: { type: 'photographer' | 'studio' }) {
  const [params] = useSearchParams();
  return <ProviderDirectory type={type} key={`${type}:${params}`} />;
}

function ProviderDirectory({ type }: { type: 'photographer' | 'studio' }) {
  const t = useStrings();
  const { ref: resultsStart, visible } = useVisible<HTMLDivElement>();
  const [params, setParams] = useSearchParams();
  const filters = usePackageFilters(params);
  const query = params.get('q') ?? '';
  const city = params.get('city') ?? '';
  const genre = params.get('genre') ?? '';
  const [draftQuery, setDraftQuery] = useState(query);
  const [draftCity, setDraftCity] = useState(city);
  const [draftGenre, setDraftGenre] = useState(genre);
  const plural = type === 'studio' ? 'studios' : 'photographers';
  const pageSize = type === 'studio' ? 6 : 9;
  const results = useInfiniteQuery({
    queryKey: [
      'api',
      'provider-directory',
      type,
      genre,
      city,
      query,
      filters.applied,
      params.get('sort'),
    ],
    enabled: visible && !filters.invalid,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => {
      const query = new URLSearchParams({ page: String(pageParam), pageSize: String(pageSize) });
      filters.write(query, filters.applied);
      if (params.get('sort') === 'price') query.set('sort', 'price');
      if (genre) query.set('genre', genre);
      if (city) query.set('city', city);
      if (params.get('q')?.trim()) query.set('q', params.get('q')!.trim());
      return api<Provider[]>(`/v1/${plural}?${query}`, { signal });
    },
    getNextPageParam: (last, pages) => (last.length === pageSize ? pages.length + 1 : undefined),
  });
  const providers = [
    ...new Map(
      results.data?.pages.flat().map((provider) => [provider.id, provider]) ?? [],
    ).values(),
  ];
  return (
    <section className={`provider-directory directory-${plural}`}>
      <header className="directory-heading">
        <p className="eyebrow">{t.curation.directoryKicker}</p>
        <h1>{type === 'studio' ? t.curation.studioTitle : t.curation.photographerTitle}</h1>
        <p>
          {type === 'studio' ? t.curation.studioDescription : t.curation.photographerDescription}
        </p>
      </header>
      <form
        className="directory-filters"
        onSubmit={(event) => {
          event.preventDefault();
          if (filters.error) return;
          const next = new URLSearchParams(params);
          for (const [key, value] of [
            ['q', providerTerm(draftQuery).slice(0, maxEmailLength)],
            ['city', draftCity],
            ['genre', draftGenre],
          ]) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          filters.write(next, filters.draft);
          setParams(next);
        }}
      >
        <div className="directory-search-field">
          <ProviderLookup
            providerType={type}
            label={t.discovery.searchNames}
            value={draftQuery}
            onChange={setDraftQuery}
          />
        </div>
        <ProvinceSelect value={draftCity} onChange={setDraftCity} />
        <Select label={t.genres} value={draftGenre} onChange={setDraftGenre}>
          <option value="">{t.all}</option>
          {genres.map((value) => (
            <option key={value} value={value}>
              {t.genreLabels[value]}
            </option>
          ))}
        </Select>
        <PackageFilters filters={filters} />
        <Action type="submit" disabled={Boolean(filters.error)}>
          {t.curation.apply}
        </Action>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setDraftCity('');
            setDraftQuery('');
            setDraftGenre('');
            const next = new URLSearchParams(params);
            next.delete('q');
            next.delete('city');
            next.delete('genre');
            filters.clear(next);
            setParams(next);
          }}
        >
          {t.explore.clear}
        </button>
      </form>
      <div className="search-start" ref={resultsStart} />
      {!filters.invalid && <QueryState query={results} />}
      {results.isSuccess && !providers.length ? (
        <p className="empty-state">{t.explore.noResults}</p>
      ) : null}
      <div className="directory-grid">
        {providers.map((provider) => (
          <ProviderCard key={provider.id} provider={provider} />
        ))}
      </div>
      <SearchPagination
        query={results}
        label={type === 'studio' ? t.discovery.loadMoreStudios : t.discovery.loadMorePhotographers}
      />
    </section>
  );
}
