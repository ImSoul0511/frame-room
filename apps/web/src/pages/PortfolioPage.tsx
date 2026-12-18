import { portfolioInputSchema } from '@frameroom/shared';
import { AlbumFields, type AlbumInfo } from '../features/catalog/AlbumFields';
import { EditablePortfolioCard } from '../features/catalog/PortfolioCard';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Portfolio, Image, Studio } from '../lib/types';
import { api, patch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi, useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
import { Action, Feedback, Modal, PageHeading, QueryState, Select } from '../components/ui';
import { PhotographerForm } from '../features/catalog/ProviderForms';
import { PortfolioAuthor, PortfolioMenu, AlbumTags } from '../features/catalog/PortfolioViewer';
import { PhotoGallery } from '../features/profiles/PhotoGallery';
import { PortfolioUpload } from '../features/catalog/PortfolioUpload';
import { SampleBookingPicker } from '../features/booking/PortfolioSamples';

export function PortfolioPage({ studio }: { studio?: Studio }) {
  const t = useStrings();
  const { profile } = useAuth();
  const list = useApi<Portfolio[]>('/v1/me/portfolios');
  const albums = (list.data ?? []).filter((album) =>
    studio ? album.studioId === studio.id : !album.studioId,
  );
  const personal = !studio && Boolean(profile?.roles.includes('photographer'));
  if (!studio && !personal && !profile?.roles.includes('studio_manager'))
    return (
      <>
        <PageHeading title={t.portfolio.profile} />
        <div className="narrow-page">
          <PhotographerForm />
        </div>
      </>
    );
  return (
    <>
      <header className="portfolio-list-heading">
        <h1>{t.workspaceUi.portfolioNav}</h1>
        <div className="portfolio-editor-toolbar">
          {(personal || studio?.role === 'manager') && <SampleBookingPicker />}
          <Link
            className="button-link dark"
            to={studio ? `/studio/${studio.id}/portfolio/new` : '/portfolio/new'}
          >
            <span aria-hidden="true">＋</span> {t.portfolio.new}
          </Link>
        </div>
      </header>
      <QueryState query={list} empty={list.isSuccess && albums.length === 0} />
      {albums.length ? (
        <div className="media-grid portfolio-list-grid">
          {albums.map((portfolio) => (
            <EditablePortfolioCard key={portfolio.id} portfolio={portfolio} />
          ))}
        </div>
      ) : null}
    </>
  );
}
export function PortfolioDetailPage() {
  const t = useStrings();
  const { id = '', studioId } = useParams();
  const { profile } = useAuth();
  const [params] = useSearchParams();
  const canEdit = Boolean(profile && (studioId || params.get('edit') === '1'));
  const detail = useApi<{ portfolio: Portfolio; images: Image[] }>(
    `/v1/${canEdit ? 'me/' : ''}portfolios/${id}`,
    true,
    canEdit ? 240000 : undefined,
    canEdit ? 0 : 60000,
  );
  const [status, setStatus] = useState<'' | Portfolio['status']>('');
  const [info, setInfo] = useState<AlbumInfo | null>(null);
  const input = portfolioInputSchema.safeParse({ ...info, status });
  const nav = useNavigate();
  const update = useTask(async () => {
    if (!input.success) return;
    await patch(`/v1/portfolios/${id}`, input.data);
    await detail.refetch();
    setInfo(null);
  });
  const publish = useTask(async () => {
    const album = detail.data!.portfolio;
    await patch('/v1/portfolios/' + id, {
      title: album.title,
      description: album.description,
      genre: album.genre,
      status: 'published',
    });
  });
  const remove = useTask(() => api(`/v1/portfolios/${id}`, { method: 'DELETE' }));
  if (!detail.data || detail.isError) return <QueryState query={detail} />;
  const p = detail.data.portfolio;
  if (studioId && p.studioId !== studioId) return <p role="alert">{t.errors.not_found}</p>;
  const photos = detail.data.images;
  if (canEdit) {
    return (
      <div className="portfolio-editor">
        <header className="portfolio-editor-header">
          <div>
            <span className="muted">
              {photos.length} {t.profileUi.photos} · {t.portfolio[p.status]}
            </span>
          </div>
          <div className="portfolio-editor-toolbar">
            <PortfolioUpload
              key={id}
              portfolioId={id}
              photos={photos}
              studioId={p.studioId ?? undefined}
              allowApproved={p.status !== 'hidden'}
            />
            {p.status === 'published' && (
              <Link
                className="album-tool"
                target={studioId ? '_blank' : undefined}
                rel="noopener noreferrer"
                to={'/portfolios/' + id}
                aria-label={t.site.viewAlbum}
                title={t.site.viewAlbum}
              >
                <svg
                  aria-hidden="true"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.65"
                >
                  <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </Link>
            )}
            {p.status === 'draft' && photos.length > 0 && (
              <Action
                pending={publish.isPending}
                disabled={Boolean(info) || update.isPending || remove.isPending}
                onClick={() => publish.mutate()}
              >
                {t.site.publish}
              </Action>
            )}
            <PortfolioMenu album={p} editing>
              <Action
                secondary
                pending={remove.isPending}
                disabled={update.isPending}
                onClick={() => {
                  if (window.confirm(t.portfolio.deleteAlbum + ' · ' + p.title + '?'))
                    remove.mutate(undefined, {
                      onSuccess: () =>
                        nav(
                          p.studioId ? '/studio/' + p.studioId + '?tab=portfolio' : '/portfolio',
                          { replace: true },
                        ),
                    });
                }}
              >
                {t.portfolio.deleteAlbum}
              </Action>
            </PortfolioMenu>
          </div>
        </header>

        <Feedback error={publish.error ?? remove.error} />
        <div className="portfolio-editor-workspace">
          <div className="portfolio-editor-media">
            {photos.length ? (
              <PhotoGallery photos={photos} portfolio={p} canEdit carousel />
            ) : (
              <p className="empty-state">{t.discovery.noImage}</p>
            )}
          </div>

          <aside className="portfolio-content-panel" aria-label={t.portfolio.editContent}>
            <div
              className="portfolio-content-display"
              role="button"
              tabIndex={0}
              aria-label={t.portfolio.editContent}
              onClick={() => {
                if (remove.isPending) return;
                setStatus(p.status);
                update.reset();
                setInfo({ title: p.title, description: p.description, genre: p.genre });
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  event.currentTarget.click();
                }
              }}
            >
              <h1>{p.title}</h1>
              <p className="portfolio-content-description">
                {p.description || t.portfolio.addDescription}
              </p>
              <span className="portfolio-content-genre">
                {t.genreLabels[p.genre as keyof typeof t.genreLabels]}
              </span>
            </div>
          </aside>
        </div>
        {info && (
          <Modal
            title={t.portfolio.editContent}
            closeDisabled={update.isPending || remove.isPending}
            onClose={() => {
              if (!update.isPending && !remove.isPending) {
                setInfo(null);
                update.reset();
              }
            }}
          >
            <div className="form-stack">
              <fieldset
                className="portfolio-content-fields"
                disabled={update.isPending || remove.isPending}
              >
                <AlbumFields value={info} onChange={setInfo} />
                <Select
                  label={t.portfolio.status}
                  value={status || p.status}
                  onChange={(value) => setStatus(value as Portfolio['status'])}
                >
                  <option value="draft">{t.portfolio.draft}</option>
                  <option value="published" disabled={!photos.length}>
                    {t.portfolio.published}
                  </option>
                  {p.status === 'hidden' && (
                    <option value="hidden" disabled>
                      {t.portfolio.hidden}
                    </option>
                  )}
                </Select>
              </fieldset>
              <Feedback error={update.error} />
              <div className="row wrap portfolio-content-actions">
                <Action
                  pending={update.isPending}
                  disabled={
                    remove.isPending ||
                    !input.success ||
                    p.status === 'hidden' ||
                    (status === p.status &&
                      input.data.title === p.title &&
                      input.data.genre === p.genre &&
                      input.data.description === p.description)
                  }
                  onClick={() => update.mutate()}
                >
                  {t.save}
                </Action>
                <Action
                  secondary
                  disabled={update.isPending}
                  onClick={() => {
                    setInfo(null);
                    update.reset();
                  }}
                >
                  {t.cancel}
                </Action>
              </div>
            </div>
          </Modal>
        )}
      </div>
    );
  }
  return (
    <article className="portfolio-post">
      <header className="portfolio-post-header">
        <PortfolioAuthor album={p} />
        <PortfolioMenu album={p} />
      </header>
      <div className="post-intro">
        <div>
          <h1>{p.title}</h1>
          {p.description && <p className="album-description">{p.description}</p>}
        </div>
        <div>
          <AlbumTags album={p} photos={photos} />
          <small>
            {photos.length} {t.profileUi.photos}
          </small>
        </div>
      </div>
      {photos.length ? (
        <PhotoGallery photos={photos} portfolio={p} />
      ) : (
        <p className="empty-state" role="status">
          {t.discovery.noImage}
        </p>
      )}
    </article>
  );
}
