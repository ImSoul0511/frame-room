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
  const albumsWithCovers = (list.data ?? []).flatMap((portfolio) => {
    const coverUrl = portfolio.coverUrl?.trim();
    return coverUrl ? [{ ...portfolio, coverUrl }] : [];
  });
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
        title={t.portfolio.title}
        subtitle={t.portfolio.subtitle}
        action={
          <Link className="button-link dark" to="/portfolio/new">
            {t.portfolio.new}
          </Link>
        }
      />
      <QueryState query={list} empty={list.data?.length === 0} />
      {albumsWithCovers.length ? (
        <div className="media-grid">
          {albumsWithCovers.map((portfolio) => (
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
  );
  const [status, setStatus] = useState<'' | Portfolio['status']>('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const nav = useNavigate();
  const update = useTask(async () => {
    const p = detail.data!.portfolio;
    const input = {
      title: p.title,
      description: p.description,
      genre: p.genre,
      status: status || p.status,
    };
    await patch(`/v1/portfolios/${id}`, input);
    setSettingsOpen(false);
  });
  const remove = useTask(async () => {
    await api(`/v1/portfolios/${id}`, { method: 'DELETE' });
    nav('/portfolio');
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
            <PortfolioUpload key={id} portfolioId={id} photos={photos} />
            <Action
              secondary
              onClick={() => {
                setStatus(p.status);
                update.reset();
                remove.reset();
                setSettingsOpen(true);
              }}
            >
              {t.portfolio.albumSettings}
            </Action>
          </div>
        </div>
        {photos.length ? <PhotoGallery photos={photos} portfolio={p} canEdit /> : null}
        {settingsOpen ? (
          <Modal
            title={t.portfolio.albumSettings}
            onClose={() => {
              if (!update.isPending && !remove.isPending) setSettingsOpen(false);
            }}
          >
            <div className="form-stack">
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
                  disabled={remove.isPending || status === p.status || p.status === 'hidden'}
                  onClick={() => update.mutate()}
                >
                  {t.save}
                </Action>
                <Action
                  secondary
                  pending={remove.isPending}
                  disabled={update.isPending}
                  onClick={() => remove.mutate()}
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
      <PageHeading
        title={p.description || t.profileUi.gallery}
        action={<ReportButton targetType="portfolio" targetId={id} />}
      />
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
