import { portfolioInputSchema } from '@frameroom/shared';
import { AlbumFields, type AlbumInfo } from '../features/catalog/AlbumFields';
import { EditablePortfolioCard } from '../features/catalog/PortfolioCard';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Portfolio, Image } from '../lib/types';
import { api, patch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi, useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
import { Action, Feedback, Modal, PageHeading, QueryState, Select } from '../components/ui';
import { PhotographerForm } from '../features/catalog/ProviderForms';
import { ReportButton } from './SettingsPage';
import { PhotoGallery } from '../features/profiles/PhotoGallery';
import { PortfolioUpload } from '../features/catalog/PortfolioUpload';

export function PortfolioPage() {
  const t = useStrings();
  const { profile } = useAuth();
  const list = useApi<Portfolio[]>('/v1/me/portfolios');
  const albums = list.data ?? [];
  const personal = Boolean(profile?.roles.includes('photographer'));
  if (!personal && !profile?.roles.includes('studio_manager'))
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
      <PageHeading
        title={t.workspaceUi.portfolioNav}
        subtitle={t.portfolio.subtitle}
        action={
          <Link className="button-link dark" to="/portfolio/new">
            {t.portfolio.new}
          </Link>
        }
      />
      <QueryState query={list} empty={list.data?.length === 0} />
      {albums.length ? (
        <div className="media-grid">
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
  const { id = '' } = useParams();
  const { profile } = useAuth();
  const [params] = useSearchParams();
  const canEdit = Boolean(profile && params.get('edit') === '1');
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
  const remove = useTask(async () => {
    await api(`/v1/portfolios/${id}`, { method: 'DELETE' });
    nav(
      detail.data?.portfolio.studioId ? `/studio/${detail.data.portfolio.studioId}` : '/portfolio',
      { replace: true },
    );
  });
  if (!detail.data) return <QueryState query={detail} />;
  const p = detail.data.portfolio;
  const photos = detail.data.images;
  if (canEdit) {
    return (
      <div className="portfolio-editor">
        <header className="portfolio-editor-header">
          <h1>{p.title}</h1>
          {p.description ? <p>{p.description}</p> : null}
        </header>
        <div className="portfolio-editor-toolbar">
          <span className="muted">
            {photos.length} {t.profileUi.photos} · {t.portfolio[p.status]}
          </span>
          <div className="row wrap">
            {p.status === 'published' && (
              <Link className="text-button" to={'/portfolios/' + id}>
                {t.site.viewAlbum}
              </Link>
            )}
            {p.status === 'draft' && photos.length > 0 && (
              <Action pending={publish.isPending} onClick={() => publish.mutate()}>
                {t.site.publish}
              </Action>
            )}
            <PortfolioUpload key={id} portfolioId={id} photos={photos} />
            <Action
              secondary
              onClick={() => {
                setStatus(p.status);
                update.reset();
                remove.reset();
                setInfo({ title: p.title, description: p.description, genre: p.genre });
              }}
            >
              {t.portfolio.albumSettings}
            </Action>
          </div>
        </div>
        <Feedback error={publish.error} />
        {photos.length ? <PhotoGallery photos={photos} portfolio={p} canEdit /> : null}
        {info ? (
          <Modal
            title={t.portfolio.albumSettings}
            onClose={() => {
              if (!update.isPending && !remove.isPending) setInfo(null);
            }}
          >
            <div className="form-stack">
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
                {p.status === 'hidden' ? (
                  <option value="hidden" disabled>
                    {t.portfolio.hidden}
                  </option>
                ) : null}
              </Select>
              <Feedback error={update.error ?? remove.error} />
              <div className="row wrap">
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
                  pending={remove.isPending}
                  disabled={update.isPending}
                  onClick={() => {
                    if (window.confirm(`${t.portfolio.deleteAlbum} · ${p.title}?`)) remove.mutate();
                  }}
                >
                  {t.portfolio.deleteAlbum}
                </Action>
              </div>
            </div>
          </Modal>
        ) : null}
      </div>
    );
  }
  return (
    <>
      <PageHeading title={p.title} action={<ReportButton targetType="portfolio" targetId={id} />} />
      {p.description && <p className="album-description">{p.description}</p>}
      <div className="gallery-heading">
        <p className="eyebrow">{t.genreLabels[p.genre as keyof typeof t.genreLabels]}</p>
        <span className="muted">
          {photos.length} {t.profileUi.photos}
        </span>
      </div>
      <PhotoGallery photos={photos} portfolio={p} />
    </>
  );
}
