import { SearchPagination } from '../features/catalog/SearchPagination';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { genres, idSchema } from '@frameroom/shared';

import { Action, Feedback, QueryState, Select } from '../components/ui';
import { Reveal } from '../components/Reveal';
import { PhotoDiscoveryGrid } from '../features/catalog/PhotoDiscoveryGrid';
import { useDiscoveryPhotos } from '../features/catalog/useDiscoveryPhotos';
import { TagFilterDialog } from '../features/catalog/TagFilterDialog';
import type { Genre } from '../features/catalog/genre-art';
import { useStrings } from '../lib/i18n';

export function GenrePage() {
  const { genre } = useParams();
  const [params] = useSearchParams();
  return (
    <GenreCollection
      key={params.get('q') ?? ''}
      genre={genres.includes(genre as Genre) ? (genre as Genre) : undefined}
    />
  );
}
function GenreCollection({ genre }: { genre?: Genre }) {
  const t = useStrings();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const keyword = (params.get('q') ?? '').normalize('NFC').trim().slice(0, 120);
  const [draft, setDraft] = useState(keyword);
  const selectedTags = (params.get('tags') ?? '').split(',').filter(Boolean).slice(0, 10);
  const photographerId = idSchema.safeParse(params.get('photographerId')).data;
  const studioId = !photographerId ? idSchema.safeParse(params.get('studioId')).data : undefined;
  const choice = params.get('sort') ?? '';
  const sort = ['name', 'oldest', 'newest'].includes(choice)
    ? choice
    : keyword
      ? 'relevance'
      : 'newest';
  const changeParam = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next);
  };
  const { query: collection, photos: displayed } = useDiscoveryPhotos({
    keyword,
    genre,
    tags: selectedTags,
    sort,
    photographerId,
    studioId,
  });
  const clear = () => {
    const next = new URLSearchParams(params);
    for (const key of ['q', 'tags', 'sort', 'photographerId', 'studioId']) next.delete(key);
    setDraft('');
    setParams(next);
  };
  return (
    <div className="explore-page photo-explore-page">
      <section
        id="collections"
        className="photographer-collection"
        aria-labelledby="collection-title"
      >
        <Reveal>
          <div className="section-header">
            <div>
              <p className="eyebrow">{t.curation.genreKicker}</p>
              <h1 id="collection-title">
                <span className="section-highlight">
                  {genre ? t.genreLabels[genre] : t.site.photoExploreTitle}
                </span>
              </h1>
              <p className="section-description">{t.site.photoExploreDescription}</p>
            </div>
            <button className="text-button" onClick={clear}>
              {t.explore.clear}
            </button>
          </div>
        </Reveal>
        {(photographerId || studioId) && (
          <button
            type="button"
            className="chip selected"
            onClick={() => changeParam(photographerId ? 'photographerId' : 'studioId', '')}
          >
            {t.site.selectedAuthor}
            {displayed[0]?.ownerName ? ' · ' + displayed[0].ownerName : ''} ×
          </button>
        )}
        <form
          className="collection-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            changeParam('q', draft.trim());
          }}
        >
          <label className="sr-only" htmlFor="collection-search">
            {t.explore.search}
          </label>
          <input
            id="collection-search"
            type="search"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t.site.photoSearchPlaceholder}
            maxLength={120}
          />
          <Action type="submit">{t.explore.search}</Action>
        </form>
        <div className="collection-toolbar photo-discovery-toolbar">
          <div className="photo-genre-filter">
            <Select
              label={t.genres}
              value={genre ?? ''}
              onChange={(value) =>
                navigate({
                  pathname: value ? `/genres/${value}` : '/inspiration',
                  search: params.toString(),
                })
              }
            >
              <option value="">{t.all}</option>
              {genres.map((value) => (
                <option key={value} value={value}>
                  {t.genreLabels[value]}
                </option>
              ))}
            </Select>
          </div>
          <TagFilterDialog
            selected={selectedTags}
            onChange={(tags) => changeParam('tags', tags.join(','))}
          />
          <Select
            label={t.discovery.sort}
            value={sort}
            onChange={(value) => changeParam('sort', value)}
          >
            <option value="newest">{t.design.newest}</option>
            {keyword ? <option value="relevance">{t.workspaceUi.photoRelevance}</option> : null}
            <option value="oldest">{t.design.oldest}</option>
            <option value="name">{t.portfolio.caption}</option>
          </Select>
        </div>
        <div className="search-start" />
        <QueryState query={collection} />
        {!displayed.length && collection.isSuccess ? (
          <p className="empty-state">{t.explore.noResults}</p>
        ) : null}
        <PhotoDiscoveryGrid photos={displayed} />
        <div className="photo-page-status">
          <span className="muted" role="status" aria-live="polite">
            {displayed.length} {t.site.photosLoaded}
            {collection.isSuccess && !collection.hasNextPage && displayed.length > 0 && (
              <span> · {t.discovery.allLoaded}</span>
            )}
          </span>
          <SearchPagination query={collection} label={t.site.loadMorePhotos} />
          <Feedback error={collection.isFetchNextPageError ? collection.error : null} />
        </div>
      </section>
    </div>
  );
}
