import { ApprovedPhotoPicker, type ApprovedPhoto } from '../features/booking/ApprovedPhotoPicker';
import { isPhotoCaptionTooLong } from '../features/catalog/photo-metadata';
import { AlbumPhotoCarousel } from '../features/catalog/AlbumPhotoCarousel';
import { BackControl } from '../components/BackControl';
import {
  readAlbumDraft,
  saveAlbumDraft,
  type AlbumDraft,
} from '../features/catalog/portfolio-drafts';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { portfolioInputSchema } from '@frameroom/shared';
import {
  Action,
  Feedback,
  FilePicker,
  Form,
  PageHeading,
  QueryState,
  Select,
} from '../components/ui';
import { AlbumFields } from '../features/catalog/AlbumFields';
import {
  PortfolioSelection,
  usePortfolioSelection,
  snapshotPhotos,
} from '../features/catalog/PortfolioUpload';
import { patch, post } from '../lib/api';
import { useApi, useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import type { Portfolio, Studio } from '../lib/types';

export function PortfolioCreatePage() {
  const { profile } = useAuth();
  const [params] = useSearchParams();
  const studio = useParams().studioId ?? params.get('studio') ?? '';
  const key = JSON.stringify([profile?.id, studio]);
  return <CreateAlbum key={key} draftKey={key} initialOwner={studio} />;
}
function CreateAlbum({ draftKey, initialOwner }: { draftKey: string; initialOwner: string }) {
  const t = useStrings();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [owner, setOwner] = useState(initialOwner);
  const personal = !initialOwner && Boolean(profile?.roles.includes('photographer'));
  const needsStudios = Boolean(
    !personal || profile?.roles.includes('studio_manager') || initialOwner,
  );
  const studios = useApi<Studio[]>('/v1/me/studios', needsStudios);
  const managers =
    studios.data?.filter(
      (item) => item.role === 'manager' && (!initialOwner || item.id === initialOwner),
    ) ?? [];
  const studio = owner || (!personal && managers.length === 1 ? managers[0].id : '');
  const selectedStudio = managers.find((item) => item.id === studio);
  const validOwner = studio ? Boolean(selectedStudio) : personal;
  const [info, setInfo] = useState({ title: '', description: '', genre: 'portrait' });
  const [created, setCreated] = useState<Portfolio>();
  const selection = usePortfolioSelection();
  const [approvedPhotos, setApprovedPhotos] = useState<ApprovedPhoto[]>([]);
  const copied = useRef(new Set<string>());
  const [publish, setPublish] = useState(false);
  const [ready, setReady] = useState(false);
  const [savedLocally, setSavedLocally] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [submissionId, setSubmissionId] = useState(() => crypto.randomUUID() as string);
  const finished = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { drafts, saved } = selection;
  const restore = useRef(selection.restore);
  useEffect(() => {
    let active = true;
    void readAlbumDraft(draftKey)
      .then((draft) => {
        if (!active || !draft || (initialOwner && draft.owner !== initialOwner)) return;
        setOwner(draft.owner);
        setInfo(draft.info);
        setCreated(draft.created);
        setApprovedPhotos(draft.approvedPhotos ?? []);
        copied.current = new Set(draft.copiedDeliveryIds ?? []);
        setSubmissionId(draft.submissionId);
        restore.current(draft.photos, draft.saved);
      })
      .catch(() => {
        if (active) setStorageError(true);
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, [draftKey, initialOwner]);
  const input = portfolioInputSchema.safeParse({ ...info, status: 'draft' });
  const hasPhotos = selection.drafts.length > 0;
  const create = useTask(async () => {
    if (!input.success) return;
    if (hasPhotos && !(await selection.validate())) return;
    const portfolio =
      created ??
      (await post<Portfolio>(
        studio ? `/v1/studios/${studio}/portfolios` : '/v1/portfolios',
        input.data,
        submissionId,
      ));
    setCreated(portfolio);
    let remainingPhotos = snapshotPhotos(drafts);
    let savedPhotos = saved;
    const checkpoint = (photos: AlbumDraft['photos'], saved: number) => {
      remainingPhotos = photos;
      savedPhotos = saved;
      void saveAlbumDraft(draftKey, {
        owner,
        info,
        created: portfolio,
        photos,
        saved,
        submissionId,
        approvedPhotos,
        copiedDeliveryIds: [...copied.current],
      }).catch(() => setStorageError(true));
    };
    checkpoint(snapshotPhotos(drafts), saved);
    if (hasPhotos && !(await selection.submit(portfolio.id, checkpoint))) return;
    for (const photo of approvedPhotos) {
      if (copied.current.has(photo.deliveryId)) continue;
      await post(
        '/v1/bookings/' + photo.bookingId + '/deliveries/' + photo.deliveryId + '/portfolio',
        {
          action: 'copy',
          portfolioId: portfolio.id,
          studioId: studio || undefined,
          photo: photo.info,
        },
      );
      copied.current.add(photo.deliveryId);
      checkpoint(remainingPhotos, savedPhotos);
    }
    if (!mounted.current) return;
    if (publish && (hasPhotos || saved > 0 || approvedPhotos.length > 0))
      await patch('/v1/portfolios/' + portfolio.id, { ...input.data, status: 'published' });
    finished.current = true;
    await saveAlbumDraft(draftKey).catch(() => setStorageError(true));
    if (mounted.current)
      navigate(
        studio
          ? `/studio/${studio}/portfolio/${portfolio.id}`
          : `/portfolios/${portfolio.id}?edit=1`,
        { replace: true },
      );
  });
  const pending = create.isPending;
  const dirty = Boolean(
    info.title || info.description || drafts.length || approvedPhotos.length || created,
  );
  useEffect(() => {
    if (!ready || pending || finished.current) return;
    let active = true;
    const save = saveAlbumDraft(
      draftKey,
      dirty
        ? {
            owner,
            info,
            created,
            photos: snapshotPhotos(drafts),
            saved,
            submissionId,
            approvedPhotos,
            copiedDeliveryIds: [...copied.current],
          }
        : undefined,
    );
    void save
      .then(() => {
        if (active) {
          setSavedLocally(dirty);
          setStorageError(false);
        }
      })
      .catch(() => {
        if (active) setStorageError(true);
      });
    return () => {
      active = false;
    };
  }, [
    ready,
    draftKey,
    dirty,
    owner,
    info,
    created,
    drafts,
    saved,
    submissionId,
    pending,
    approvedPhotos,
  ]);
  useEffect(() => {
    if (!pending && !(dirty && storageError)) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending, dirty, storageError]);
  function discard() {
    if (!window.confirm(t.site.discardDraft + '?')) return;
    selection.close();
    setOwner(initialOwner);
    setInfo({ title: '', description: '', genre: 'portrait' });
    setCreated(undefined);
    setSubmissionId(crypto.randomUUID());
    setPublish(false);
    setApprovedPhotos([]);
    copied.current.clear();
    create.reset();
  }
  if (!ready)
    return (
      <p className="loading" role="status">
        {t.pending}
      </p>
    );
  const disabled =
    !input.success ||
    (!created && !validOwner) ||
    selection.invalid ||
    approvedPhotos.some((photo) => photo.info && isPhotoCaptionTooLong(photo.info.caption));
  return (
    <div className="portfolio-create">
      <PageHeading
        title={t.portfolio.new}
        action={
          !pending && (
            <BackControl
              to={
                initialOwner || selectedStudio
                  ? `/studio/${initialOwner || studio}?tab=portfolio`
                  : '/portfolio'
              }
            />
          )
        }
      />
      <section className="portfolio-create-panel">
        <Form
          onSubmit={() => {
            if (!create.isPending && !disabled) create.mutate();
          }}
        >
          <section className="composition-media">
            <div
              className="portfolio-picker"
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = pending ? 'none' : 'copy';
                event.currentTarget.classList.toggle('is-dragging', !pending);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                  event.currentTarget.classList.remove('is-dragging');
              }}
              onDrop={(event) => {
                event.preventDefault();
                event.currentTarget.classList.remove('is-dragging');
                if (!pending && event.dataTransfer.files.length)
                  selection.addFiles(Array.from(event.dataTransfer.files));
              }}
            >
              <div className="portfolio-source-actions">
                <FilePicker
                  label={t.portfolio.upload}
                  multiple
                  disabled={pending}
                  onFiles={selection.addFiles}
                />
                <ApprovedPhotoPicker
                  hidePreview
                  studioId={studio || undefined}
                  value={approvedPhotos}
                  onChange={setApprovedPhotos}
                  disabled={pending}
                />
              </div>
              {!hasPhotos ? (
                <span className="muted">
                  <span className="portfolio-drag-hint">{t.site.dropPhotos} · </span>
                  {t.portfolio.fileHint}
                </span>
              ) : (
                <strong>
                  {created ? t.site.pendingFiles + ' · ' : ''}
                  {selection.drafts.length} {t.profileUi.photos}
                </strong>
              )}
            </div>
            <AlbumPhotoCarousel
              allowCover={!created}
              selection={selection}
              approvedPhotos={approvedPhotos}
              onApprovedChange={setApprovedPhotos}
              studioId={studio || undefined}
              pending={pending}
            />
            <PortfolioSelection
              hideThumbnails
              hideFields
              allowCover={!created}
              hideCount
              selection={selection}
              pending={create.isPending}
            />
          </section>
          <section className="composition-settings">
            {created ? (
              <strong>
                {created.title} · {t.portfolio.draft}
              </strong>
            ) : (
              <fieldset disabled={create.isPending} className="portfolio-album-fields">
                {needsStudios && (studios.isPending || studios.error) ? (
                  <QueryState query={studios} />
                ) : null}
                {needsStudios && studios.isSuccess && (managers.length > 0 || owner) ? (
                  !personal && managers.length === 1 && selectedStudio ? (
                    <strong>{selectedStudio.name}</strong>
                  ) : (
                    <Select
                      label={t.nav.studio}
                      required={!personal}
                      value={selectedStudio?.id ?? (studio ? 'unavailable' : '')}
                      onChange={(next) => {
                        setOwner(next);
                        setApprovedPhotos([]);
                        copied.current.clear();
                      }}
                    >
                      {studio && !selectedStudio ? (
                        <option disabled value="unavailable">
                          {t.portfolio.unavailableOwner}
                        </option>
                      ) : null}
                      <option value="" disabled={!personal}>
                        {personal ? t.portfolio.own : t.nav.studio}
                      </option>
                      {managers.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </Select>
                  )
                ) : null}
                {!personal && studios.isSuccess && !managers.length ? (
                  <p role="alert">{t.portfolio.unavailableOwner}</p>
                ) : null}
                <AlbumFields value={info} onChange={setInfo} />
              </fieldset>
            )}

            <Feedback error={create.error} />
            {(hasPhotos || saved > 0 || approvedPhotos.length > 0) && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={publish}
                  disabled={pending}
                  onChange={(e) => setPublish(e.target.checked)}
                />
                {t.site.publishAfter}
              </label>
            )}
            <div className="row wrap">
              <Action type="submit" pending={create.isPending} disabled={disabled}>
                {publish &&
                (hasPhotos || saved > 0 || approvedPhotos.length > 0) &&
                !selection.failed
                  ? t.site.publish
                  : selection.failed
                    ? t.portfolio.retryUpload
                    : hasPhotos
                      ? created
                        ? t.portfolio.uploadSelection
                        : t.portfolio.createWithPhotos
                      : created
                        ? t.portfolio.openDraft
                        : t.portfolio.createDraft}
              </Action>
              {created && hasPhotos && !create.isPending ? (
                <Link
                  to={
                    studio
                      ? `/studio/${studio}/portfolio/${created.id}`
                      : `/portfolios/${created.id}?edit=1`
                  }
                  replace
                >
                  {t.portfolio.openDraft}
                </Link>
              ) : null}
            </div>
            {dirty && !pending && (
              <div className="row wrap">
                <small role="status">
                  {storageError ? t.site.draftError : savedLocally ? t.site.localDraft : t.pending}
                </small>
                <Action secondary onClick={discard}>
                  {t.site.discardDraft}
                </Action>
              </div>
            )}
          </section>
        </Form>
      </section>
    </div>
  );
}
