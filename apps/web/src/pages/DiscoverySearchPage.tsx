import { SearchPagination } from '../features/catalog/SearchPagination';
import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { genres, maxEmailLength } from '@frameroom/shared';
import { Action, QueryState, Select } from '../components/ui';
import { MoneyField } from '../components/MoneyField';
import { PhotoDiscoveryGrid } from '../features/catalog/PhotoDiscoveryGrid';
import { useDiscoveryPhotos } from '../features/catalog/useDiscoveryPhotos';
import { TagFilterDialog } from '../features/catalog/TagFilterDialog';
import { ProviderCard } from '../features/catalog/ProviderCard';
import { ProvinceSelect } from '../features/catalog/ProvinceSelect';
import { ProviderLookup } from '../features/catalog/ProviderLookup';
import {
  clearPhotoFilters,
  providerTerm,
  targetsProvider,
} from '../features/catalog/provider-search';
import { api } from '../lib/api';
import { useStrings } from '../lib/i18n';
import '../discovery.css';

const PAGE_SIZE = 12;
const resultCache = { staleTime: 60_000, gcTime: 15 * 60_000 };

export function DiscoverySearchPage() {
  const [params] = useSearchParams();
  return <DiscoverySearch key={params.toString()} />;
}

function DiscoverySearch() {
  const t = useStrings();
  const [params, setParams] = useSearchParams();
  const mode = params.get('mode') === 'style' ? 'style' : 'photographers';
  const query = (params.get('q') ?? '').trim();
  const city = params.get('city') ?? '';
  const genre = params.get('genre') ?? '';
  const priceMax = params.get('priceMax') ?? '';
  const ratingMin = params.get('ratingMin') ?? '';
  const sort =
    params.get('sort') ?? (mode === 'style' ? (query ? 'relevance' : 'newest') : 'rating');
  const selectedTags = [
    ...new Set([...params.getAll('tag'), ...(params.get('tags') ?? '').split(',')].filter(Boolean)),
  ];
  const [draftQuery, setDraftQuery] = useState(query);
  const [draftCity, setDraftCity] = useState(city);
  const [draftGenre, setDraftGenre] = useState(genre);
  const [draftPrice, setDraftPrice] = useState(priceMax);
  const [draftRating, setDraftRating] = useState(ratingMin);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterCount = [
    city,
    genre,
    ...(mode === 'style' ? selectedTags : [priceMax, ratingMin]),
  ].filter(Boolean).length;
  const applySearch = (draftTags = selectedTags) => {
    const next = new URLSearchParams(params);
    const searchPhotos = mode === 'style' && !targetsProvider(draftQuery);
    if (mode === 'style' && !searchPhotos) clearPhotoFilters(next);
    for (const [key, value] of [
      ['q', searchPhotos ? draftQuery.trim() : providerTerm(draftQuery)],
      ['city', draftCity],
      ['genre', draftGenre],
      ['priceMax', mode === 'style' ? '' : draftPrice],
      ['ratingMin', mode === 'style' ? '' : draftRating],
    ]) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.delete('tag');
    next.delete('tags');
    if (searchPhotos && draftTags.length === 1) next.set('tag', draftTags[0]);
    else if (searchPhotos && draftTags.length) next.set('tags', draftTags.join(','));
    setParams(next);
    setFiltersOpen(false);
  };
  const { query: results, photos: portfolios } = useDiscoveryPhotos(
    { keyword: query, city, genre, tags: selectedTags, sort },
    mode === 'style',
  );
  const photographers = useInfiniteQuery({
    queryKey: ['api', 'discovery-providers', query, city, genre, priceMax, ratingMin, sort],
    enabled: mode === 'photographers',
    ...resultCache,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => {
      const search = new URLSearchParams({ page: String(pageParam), pageSize: String(PAGE_SIZE) });
      if (query) search.set('q', query);
      if (city) search.set('city', city);
      if (genre) search.set('genre', genre);
      if (priceMax) search.set('priceMax', priceMax);
      if (ratingMin) search.set('ratingMin', ratingMin);
      if (sort === 'price') search.set('sort', sort);
      return api<(import('@frameroom/shared').Provider & { coverUrl?: string | null })[]>(
        `/v1/explore?${search}`,
        { signal },
      );
    },
    getNextPageParam: (last, pages) => (last.length === PAGE_SIZE ? pages.length + 1 : undefined),
  });
  const people = [
    ...new Map(
      (photographers.data?.pages.flat() ?? []).map((provider) => [
        `${provider.type}:${provider.id}`,
        provider,
      ]),
    ).values(),
  ];
  const changeMode = (nextMode: 'photographers' | 'style') => {
    const next = new URLSearchParams(params);
    if (nextMode === mode) return;
    for (const [key, value] of [
      ['q', draftQuery.trim()],
      ['city', draftCity],
      ['genre', draftGenre],
    ]) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.delete('priceMax');
    next.delete('ratingMin');
    if (nextMode === 'style') {
      next.set('mode', 'style');
      if (draftQuery.trim().length > 120) next.delete('q');
    } else next.delete('mode');
    next.delete('tag');
    next.delete('tags');
    next.delete('sort');
    setParams(next);
  };
  const activeQuery = mode === 'style' ? results : photographers;
  const resultCount = mode === 'style' ? portfolios.length : people.length;
  return (
    <section className="discovery-dashboard">
      <div className="discovery-layout">
        <aside className="discovery-sidebar">
          <div className="discovery-sidebar-header">
            <h2>{t.discovery.searchResults}</h2>
            <ProviderLookup
              label={t.discovery.userSearch}
              value={draftQuery}
              onChange={setDraftQuery}
              enabled={mode === 'photographers' || targetsProvider(draftQuery)}
              maxLength={mode === 'style' ? 120 : maxEmailLength}
            >
              {({ onChange, ...input }) => (
                <form
                  className="discovery-sidebar-search"
                  role="search"
                  aria-label={t.discovery.userSearch}
                  onSubmit={(event) => {
                    event.preventDefault();
                    applySearch();
                  }}
                >
                  <label className="sr-only" htmlFor="discovery-sidebar-query">
                    {t.discovery.userSearch}
                  </label>
                  <input
                    {...input}
                    id="discovery-sidebar-query"
                    type="search"
                    onChange={(event) => onChange(event.target.value)}
                    placeholder={
                      mode === 'style' ? t.discovery.searchStyles : t.discovery.searchNames
                    }
                  />
                  <button type="submit" aria-label={t.discovery.userSearch}>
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
          </div>
          <nav className="discovery-tabs" aria-label={t.discovery.resultType}>
            <button
              type="button"
              className={mode === 'photographers' ? 'active' : ''}
              aria-current={mode === 'photographers' ? 'page' : undefined}
              onClick={() => changeMode('photographers')}
            >
              <span className="discovery-tab-icon" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                >
                  <circle cx="12" cy="8" r="3.5" />
                  <path d="M5 21v-3a7 7 0 0 1 14 0v3" />
                </svg>
              </span>
              {t.discovery.photographersAndStudios}
            </button>
            <button
              type="button"
              className={mode === 'style' ? 'active' : ''}
              aria-current={mode === 'style' ? 'page' : undefined}
              onClick={() => changeMode('style')}
            >
              <span className="discovery-tab-icon" aria-hidden="true">
                ✦
              </span>
              {t.discovery.styles}
            </button>
          </nav>
          <button
            type="button"
            className="mobile-filters-toggle"
            aria-expanded={filtersOpen}
            aria-controls="discovery-filters"
            onClick={() => {
              if (filtersOpen) {
                setDraftCity(city);
                setDraftGenre(genre);
                setDraftPrice(priceMax);
                setDraftRating(ratingMin);
              }
              setFiltersOpen(!filtersOpen);
            }}
          >
            {t.discovery.filters}
            {filterCount > 0 && ` (${filterCount})`}
          </button>
          <form
            id="discovery-filters"
            data-open={filtersOpen}
            className="directory-filters"
            onSubmit={(event) => {
              event.preventDefault();
              applySearch();
            }}
          >
            <h2>{t.discovery.filters}</h2>
            <ProvinceSelect value={draftCity} onChange={setDraftCity} />
            <Select label={t.genres} value={draftGenre} onChange={setDraftGenre}>
              <option value="">{t.all}</option>
              {genres.map((value) => (
                <option key={value} value={value}>
                  {t.genreLabels[value]}
                </option>
              ))}
            </Select>
            {mode === 'style' ? (
              <TagFilterDialog selected={selectedTags} onChange={applySearch} />
            ) : (
              <>
                <MoneyField
                  label={t.workspaceUi.maxPrice}
                  value={draftPrice}
                  onChange={setDraftPrice}
                />
                <Select
                  label={t.workspaceUi.minRating}
                  value={draftRating}
                  onChange={setDraftRating}
                >
                  <option value="">{t.all}</option>
                  {[1, 2, 3, 4, 5].map((value) => (
                    <option key={value} value={value}>
                      {value} ★
                    </option>
                  ))}
                </Select>
              </>
            )}
            <Action type="submit">{t.discovery.apply}</Action>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setDraftCity('');
                setDraftGenre('');
                setDraftPrice('');
                setDraftRating('');

                const next = new URLSearchParams(params);
                next.delete('city');
                next.delete('genre');
                next.delete('priceMax');
                next.delete('ratingMin');
                next.delete('tag');
                next.delete('tags');
                setParams(next);
              }}
            >
              {t.explore.clear}
            </button>
          </form>
        </aside>
        <div
          className="discovery-results"
          aria-busy={activeQuery.isPending || activeQuery.isFetchingNextPage}
        >
          {mode === 'style' && (
            <div className="discovery-sort">
              <Select
                label={t.workspaceUi.sortBy}
                value={sort}
                onChange={(value) => {
                  const next = new URLSearchParams(params);
                  if (['relevance', 'newest', 'oldest', 'name'].includes(value))
                    next.set('sort', value);
                  else next.delete('sort');
                  setParams(next);
                }}
              >
                {[
                  ...(query ? [['relevance', t.workspaceUi.photoRelevance]] : []),
                  ['newest', t.design.newest],
                  ['oldest', t.design.oldest],
                  ['name', t.portfolio.caption],
                ].map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {query ? (
            <p className="discovery-query">
              {t.discovery.resultsFor} “{query}”
            </p>
          ) : null}
          <QueryState query={activeQuery} />
          {(mode === 'style' && results.isSuccess && !portfolios.length) ||
          (mode === 'photographers' && photographers.isSuccess && !people.length) ? (
            <p className="empty-state" role="status">
              {t.explore.noResults}
            </p>
          ) : null}
          {mode === 'photographers' ? (
            <div className="directory-grid">
              {people.map((provider, index) => (
                <ProviderCard
                  key={`${provider.type}:${provider.id}`}
                  provider={provider}
                  inlineProfile
                  prioritizeCover={index === 0}
                />
              ))}
            </div>
          ) : (
            <PhotoDiscoveryGrid className="discovery-photo-grid-compact" photos={portfolios} />
          )}
          <SearchPagination
            query={activeQuery}
            label={mode === 'style' ? t.site.loadMorePhotos : t.discovery.loadMorePhotographers}
          />
          {activeQuery.isSuccess && !activeQuery.hasNextPage && resultCount > 0 ? (
            <p className="discovery-end">{t.discovery.allLoaded}</p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
