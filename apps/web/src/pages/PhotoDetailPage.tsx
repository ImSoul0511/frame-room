import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { QueryState } from '../components/ui';
import {
  PortfolioViewer,
  PortfolioAuthor,
  PortfolioMenu,
} from '../features/catalog/PortfolioViewer';
import { ExpandPhoto } from '../components/PhotoViewer';
import { authorPhotos } from '../features/catalog/photo-links';
import { PhotoDiscoveryGrid } from '../features/catalog/PhotoDiscoveryGrid';
import { useApi } from '../lib/hooks';
import { useLanguage, useStrings } from '../lib/i18n';
import type { Image, Portfolio, Tag } from '../lib/types';

export function PhotoDetailPage() {
  const { id = '', photoId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const t = useStrings();
  const { language } = useLanguage();
  const [failed, setFailed] = useState<string>();
  const [measured, setMeasured] = useState<{ id: string; ratio: number }>();
  const [closedEntry, setClosedEntry] = useState<string>();
  const viewing = closedEntry === location.key ? undefined : photoId;
  const anchor = location.state?.albumAnchor ?? photoId;
  type AlbumDetail = {
    portfolio: Portfolio;
    images: (Omit<Image, 'tags'> & { tags: Tag[] })[];
  };
  const detail = useApi<AlbumDetail>(
    `/v1/portfolios/${id}?photoId=${encodeURIComponent(anchor ?? '')}`,
    true,
    undefined,
    60000,
  );
  // A photo lookup prioritizes the requested image and returns up to six others.
  // Resolve the album order when the result could have been truncated.
  const album = useApi<AlbumDetail>(
    `/v1/portfolios/${id}`,
    !!viewing && detail.data?.images.length === 7,
    undefined,
    60000,
  );
  const photo = (album.data?.images ?? detail.data?.images)?.find((image) => image.id === photoId);
  const portfolio = detail.data?.portfolio;
  const project = params.get('project');
  const context = project ? `?project=${encodeURIComponent(project)}` : '';
  if (!photo || !portfolio)
    return (
      <>
        <QueryState query={detail} />
        {detail.isSuccess && <p className="empty-state">{t.site.photoUnavailable}</p>}
      </>
    );

  const providerId = portfolio.photographerId ?? portfolio.studioId;
  const others = (album.data?.images ?? detail.data!.images)
    .filter((image) => image.id !== photo.id && image.url)
    .slice(0, 6);
  const photos = (album.data?.images ?? detail.data!.images)
    .filter((image) => image.url)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const index = photos.findIndex((image) => image.id === viewing);
  const ratio =
    measured?.id === photo.id
      ? measured.ratio
      : photo.width && photo.height
        ? photo.width / photo.height
        : undefined;
  return (
    <article className="photo-detail-page">
      <div
        className="photo-detail-card"
        style={ratio ? ({ '--photo-width': `${85 * ratio}svh` } as React.CSSProperties) : undefined}
      >
        <div className="photo-detail-visual">
          {photo.url && photo.url !== failed && (
            <ExpandPhoto caption={photo.caption} onClick={() => setClosedEntry(undefined)} />
          )}
          {photo.url && photo.url !== failed ? (
            <img
              key={photo.id}
              onLoad={({ currentTarget: img }) => {
                if (img.naturalHeight && img.naturalWidth / img.naturalHeight !== ratio)
                  setMeasured({ id: photo.id, ratio: img.naturalWidth / img.naturalHeight });
              }}
              src={photo.url}
              onError={() => setFailed(photo.url)}
              alt={photo.caption || t.profileUi.photo}
              width={photo.width || undefined}
              height={photo.height || undefined}
              decoding="async"
              fetchPriority="high"
            />
          ) : (
            <div role="status">
              <p>{t.discovery.noImage}</p>
              {photo.url && (
                <button
                  className="text-button"
                  type="button"
                  disabled={detail.isFetching}
                  onClick={async () => {
                    await detail.refetch();
                    setFailed(undefined);
                  }}
                >
                  {t.retry}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="photo-detail-copy">
          <p className="eyebrow">{t.site.photoDetails}</p>
          <h1>{photo.caption || t.profileUi.photo}</h1>
          <header className="portfolio-post-header">
            <PortfolioAuthor album={portfolio} />
            <PortfolioMenu album={portfolio} photo={photo} />
          </header>
          {photo.tags?.length > 0 && (
            <div className="genre-chips">
              {photo.tags.map((tag) => (
                <Link
                  className="chip"
                  key={tag.id}
                  to={
                    providerId
                      ? authorPhotos(portfolio.ownerType, providerId, project, { tag: tag.slug })
                      : '/inspiration?tags=' + encodeURIComponent(tag.slug)
                  }
                >
                  {language === 'vi' ? tag.nameVi || tag.name : tag.name}
                </Link>
              ))}
            </div>
          )}
          <dl className="photo-detail-facts">
            {photo.crewCredits && (
              <div>
                <dt>{t.site.photoCredits}</dt>
                <dd>{photo.crewCredits}</dd>
              </div>
            )}
            {photo.source && (
              <div>
                <dt>{t.site.photoSource}</dt>
                <dd>{photo.source}</dd>
              </div>
            )}
            {photo.licenseNote && (
              <div>
                <dt>{t.site.photoLicense}</dt>
                <dd>{photo.licenseNote}</dd>
              </div>
            )}
          </dl>
          <section className="photo-detail-album">
            <p className="eyebrow">{t.site.inAlbum}</p>
            <h2>
              <Link to={`/portfolios/${id}${context}`}>{portfolio.title}</Link>
            </h2>
            {portfolio.description && <p>{portfolio.description}</p>}
            <Link className="button-link" to={`/portfolios/${id}${context}`}>
              {t.site.viewAlbum}
            </Link>
          </section>
        </div>
      </div>
      {index >= 0 && (
        <PortfolioViewer
          album={portfolio}
          photos={photos}
          index={index}
          onChange={(next) => {
            const nextId = photos[next].id;
            navigate(`/portfolios/${id}/photos/${nextId}${location.search}`, {
              replace: true,
              state: { ...location.state, albumAnchor: anchor },
            });
          }}
          onClose={() => {
            if (location.state?.fromPhotoGrid) navigate(-1);
            else setClosedEntry(location.key);
          }}
        />
      )}
      {others.length > 0 && (
        <section className="photo-detail-related" aria-labelledby="related-photos-title">
          <h2 id="related-photos-title">{t.site.moreInAlbum}</h2>
          <PhotoDiscoveryGrid
            photos={others.map((image) => ({
              ...image,
              portfolioId: id,
              ownerName: portfolio.ownerName,
              tags: image.tags ?? [],
            }))}
          />
        </section>
      )}
    </article>
  );
}
