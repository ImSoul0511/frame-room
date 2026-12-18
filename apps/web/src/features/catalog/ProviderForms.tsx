import { BackControl } from '../../components/BackControl';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { PhotoFilename } from './PhotoFilename';
import { clearPhotoFieldErrors, isPhotoCaptionTooLong, photoSubmitError } from './photo-metadata';
import { MoneyField } from '../../components/MoneyField';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  catalogServiceInputSchema,
  maxBookingDurationMinutes,
  maxDeliveryDays,
  quoteInputSchema,
  photographerInputSchema,
  portfolioInputSchema,
  profileInputSchema,
  serviceInputSchema,
  type CatalogService,
  type OwnPhotographer,
  type Profile,
  type Service,
} from '@frameroom/shared';
import { api, patch, post, RequestError, upload } from '../../lib/api';
import { isOptimisticId } from '../../lib/optimistic-cache';
import type { Image, Portfolio } from '../../lib/types';
import { refreshPortfolio, runPhotoBatch } from './photo-batch';
import { GenreChoices } from './GenreChoices';
import { CopyPhotoInfo, fillMissingPhotoInfo, PhotoFields } from './PhotoFields';
import { validatePhoto, mustReplace } from './portfolio-drafts';
import { useAuth } from '../../lib/auth';
import { useApi, useTask } from '../../lib/hooks';
import './service-package-form.css';
import { ProvinceSelect } from './ProvinceSelect';
import { useStrings } from '../../lib/i18n';
import {
  Action,
  Area,
  Feedback,
  FilePicker,
  Field,
  Form,
  GenreSelect,
  NumberField,
  Modal,
  QueryState,
  Select,
} from '../../components/ui';

export function PhotographerForm() {
  const own = useApi<OwnPhotographer | null>('/v1/photographers/me');
  if (own.data === undefined) return <QueryState query={own} />;
  return <PhotographerEditor initial={own.data} />;
}

function PhotographerEditor({ initial }: { initial: OwnPhotographer | null }) {
  const t = useStrings();
  const { profile } = useAuth();
  const [bio, setBio] = useState(initial?.bio ?? '');
  const [city, setCity] = useState(initial?.city ?? '');
  const [district, setDistrict] = useState(initial?.district ?? '');
  const [selectedGenres, setGenres] = useState<OwnPhotographer['genres']>(
    initial?.genres ?? ['portrait'],
  );
  const [contact, setContact] = useState(initial?.contactEmail ?? '');
  const task = useTask(
    async () => {
      const input = photographerInputSchema.parse({
        displayName: profile?.displayName ?? initial?.displayName ?? '',
        bio,
        city,
        district,
        genres: selectedGenres,
        contactEmail: contact.trim() || null,
        styles: initial?.styles,
      });
      if (initial) await patch('/v1/photographers/me', input);
      else await post('/v1/photographers/me', input);
    },
    { dismissModal: true },
  );
  return (
    <Form onSubmit={() => task.mutate()}>
      <Area label={t.bio} value={bio} onChange={setBio} />
      <div className="two-col">
        <ProvinceSelect value={city} onChange={setCity} required />
        <Field label={t.district} value={district} onChange={setDistrict} />
      </div>
      <Field label={t.workspaceUi.contactInfo} type="email" value={contact} onChange={setContact} />
      <GenreChoices value={selectedGenres} onChange={setGenres} />
      <Feedback error={task.error} success={task.isSuccess ? t.saved : null} />
      <Action type="submit" pending={task.isPending} disabled={!selectedGenres.length || !city}>
        {t.save}
      </Action>
    </Form>
  );
}
export function ServiceForm({
  studioId,
  initial,
  onDone,
  onCancel,
  onQuote,
  modalTitle,
  additionalSettings,
}: {
  studioId?: string;
  initial?: CatalogService;
  onDone?: () => void;
  onCancel?: () => void;
  modalTitle?: string;
  additionalSettings?: ReactNode;
  onQuote?: (input: import('@frameroom/shared').PrivateQuote['terms']) => Promise<unknown>;
}) {
  const t = useStrings();
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [genre, setGenre] = useState(initial?.genre ?? 'portrait');
  const [price, setPrice] = useState(initial?.price ?? 1500000);
  const [duration, setDuration] = useState(initial?.durationMinutes ?? 120);
  const [deliveryDays, setDeliveryDays] = useState(initial?.deliveryDays ?? null);
  const [previewDays, setPreviewDays] = useState(initial?.previewDays ?? null);
  const [selectionDays, setSelectionDays] = useState(initial?.selectionDays ?? null);
  const [highlightsDays, setHighlightsDays] = useState(initial?.highlightsDays ?? null);
  const hasHighlights = ['event', 'yearbook'].includes(genre) || highlightsDays != null;
  const [photos, setPhotos] = useState(initial?.photoCount ?? 20);
  const [retouched, setRetouched] = useState(initial?.retouchedCount ?? 5);
  const [active, setActive] = useState(initial?.isActive ?? true);
  const [selectedPortfolios, setSelectedPortfolios] = useState<string[]>();
  const [albumOpen, setAlbumOpen] = useState(false);
  const [albumDraft, setAlbumDraft] = useState<Portfolio>();
  const [pendingAlbumPhotos, setPendingAlbumPhotos] = useState(false);
  const portfolios = useApi<Portfolio[]>('/v1/me/portfolios', !onQuote);
  const eligiblePortfolios = portfolios.data?.filter(
    (portfolio) =>
      portfolio.status !== 'hidden' &&
      !isOptimisticId(portfolio.id) &&
      (studioId ? portfolio.studioId === studioId : portfolio.ownerType === 'photographer'),
  );
  const portfolioIds = selectedPortfolios ?? initial?.portfolioIds ?? [];
  const [quota, setQuota] = useState(
    initial?.selectionQuota ?? Math.max(1, Math.min(200, initial?.retouchedCount ?? 5)),
  );
  const [revisions, setRevisions] = useState(initial?.revisionLimit ?? 2);
  const [quantity, setQuantity] = useState(1);
  const [selectedUnit, setUnit] = useState<Service['billingUnit']>(initial?.billingUnit);
  const unit =
    selectedUnit ??
    (genre === 'product' ? 'sku' : genre === 'food' || genre === 'drink' ? 'dish' : 'package');
  const [mode, setMode] = useState<NonNullable<Service['proofingMode']> | ''>(
    initial?.proofingMode ?? '',
  );
  const proofingMode = mode || (genre === 'event' || genre === 'yearbook' ? 'album' : 'select');
  const task = useTask(
    async () => {
      const input = serviceInputSchema.parse({
        name,
        description,
        genre,
        price,
        durationMinutes: duration,
        deliveryDays,
        highlightsDays,
        previewDays,
        selectionDays,
        photoCount: photos,
        retouchedCount: retouched,
        isActive: active,
        selectionQuota: proofingMode === 'album' ? 0 : quota,
        revisionLimit: revisions,
        billingUnit: unit,
        proofingMode,
      });
      if (onQuote) {
        await onQuote(quoteInputSchema.parse({ ...input, quantity }));
      } else {
        const catalogInput = catalogServiceInputSchema.parse({
          ...input,
          portfolioIds: selectedPortfolios,
        });
        if (initial) await patch(`/v1/services/${initial.id}`, catalogInput);
        else
          await post(studioId ? `/v1/studios/${studioId}/services` : '/v1/services', catalogInput);
        setSelectedPortfolios(undefined);
      }
    },
    { dismissModal: Boolean(onQuote) },
  );
  const formId = useId();
  const form = (
    <div className="package-editor">
      <div className="package-form-body">
        <Form
          id={formId}
          className="package-form"
          onSubmit={() => {
            if (!albumOpen && !pendingAlbumPhotos && !task.isPending)
              task.mutate(undefined, { onSuccess: onDone });
          }}
        >
          <section className="package-section">
            <h3>{t.packages.general}</h3>
            <div className="package-fields package-fields-pair">
              <Field label={t.packages.name} value={name} onChange={setName} required />
              <GenreSelect
                value={genre}
                onChange={(value) => setGenre(value as Service['genre'])}
              />
            </div>
            <Area label={t.studio.description} value={description} onChange={setDescription} />
          </section>
          <section className="package-section">
            <h3>{t.packages.pricing}</h3>
            <div className="package-fields">
              <Select
                label={t.workspaceUi.billingUnit}
                value={unit}
                onChange={(value) => setUnit(value as typeof unit)}
              >
                {(['package', 'hour', 'sku', 'dish', 'day'] as const).map((key) => (
                  <option key={key} value={key}>
                    {t.workspaceUi[`unit_${key}`]}
                  </option>
                ))}
              </Select>
              <MoneyField
                label={t.studio.price}
                value={price}
                onChange={(digits) => setPrice(Number(digits))}
                required
              />
              <NumberField
                label={unit === 'package' ? t.studio.duration : t.studio.durationPerUnit}
                value={duration}
                onChange={setDuration}
                min={15}
                max={maxBookingDurationMinutes}
                required
              />
              {onQuote ? (
                <NumberField
                  label={t.workspaceUi.quantity}
                  required
                  value={quantity}
                  onChange={setQuantity}
                  min={1}
                  max={1000}
                />
              ) : null}
            </div>
          </section>
          <section className="package-section">
            <h3>{t.packages.quantities}</h3>
            <div className="package-fields package-quantity-fields">
              <NumberField label={t.studio.photos} value={photos} onChange={setPhotos} />
              <NumberField label={t.studio.retouched} value={retouched} onChange={setRetouched} />
              <NumberField
                label={t.workspaceUi.revisions}
                value={revisions}
                onChange={setRevisions}
              />
              {proofingMode !== 'album' ? (
                <NumberField
                  label={t.workspaceUi.quota}
                  value={quota}
                  onChange={setQuota}
                  min={0}
                />
              ) : null}
            </div>
          </section>
          <section className="package-section">
            <h3>{t.packages.deadlines}</h3>
            <p className="muted package-deadline-hint">{t.packages.deadlineHint}</p>
            <div className="package-deadlines">
              <NumberField
                label={t.packages.previewDeadline}
                unit={t.packages.days}
                value={previewDays ?? ''}
                onChange={setPreviewDays}
                onClear={() => setPreviewDays(null)}
                max={selectionDays ?? deliveryDays ?? maxDeliveryDays}
              />
              <NumberField
                label={t.packages.selectionDeadline}
                unit={t.packages.days}
                value={selectionDays ?? ''}
                onChange={setSelectionDays}
                onClear={() => setSelectionDays(null)}
                min={previewDays ?? 0}
                max={deliveryDays ?? maxDeliveryDays}
              />
              <NumberField
                label={t.packages.deliveryDeadline}
                unit={t.packages.days}
                value={deliveryDays ?? ''}
                onChange={setDeliveryDays}
                onClear={() => setDeliveryDays(null)}
                max={maxDeliveryDays}
              />
              {hasHighlights && (
                <NumberField
                  label={t.packages.highlightsDeadline}
                  unit={t.packages.days}
                  value={highlightsDays ?? ''}
                  onChange={setHighlightsDays}
                  onClear={() => setHighlightsDays(null)}
                  max={deliveryDays ?? maxDeliveryDays}
                />
              )}
            </div>
          </section>
          <section className="package-section">
            <h3>{t.packages.settings}</h3>
            <div className="package-fields package-fields-pair">
              <Select
                label={t.workspaceUi.proofingMode}
                value={proofingMode}
                onChange={(value) => setMode(value as typeof mode)}
              >
                {(['select', 'album', 'print'] as const).map((key) => (
                  <option key={key} value={key}>
                    {t.workspaceUi[`proof_${key}`]}
                  </option>
                ))}
              </Select>
              {!onQuote && (
                <Select
                  label={t.portfolio.status}
                  value={String(active)}
                  onChange={(v) => setActive(v === 'true')}
                >
                  <option value="true">{t.studio.active}</option>
                  <option value="false">{t.studio.inactive}</option>
                </Select>
              )}
            </div>
          </section>
          {!onQuote && (
            <section className="service-portfolio-picker" aria-label={t.serviceUi.examples}>
              <div className="service-portfolio-heading">
                <h3>{t.serviceUi.examples}</h3>
                <Action secondary disabled={task.isPending} onClick={() => setAlbumOpen(true)}>
                  {albumDraft || pendingAlbumPhotos ? t.serviceUi.resumeAlbum : t.portfolio.new}
                </Action>
              </div>
              <p className="muted">{t.site.serviceDraftHint}</p>
              {pendingAlbumPhotos && !albumOpen ? (
                <p className="muted">{t.serviceUi.pendingAlbumPhotos}</p>
              ) : null}
              <QueryState
                query={portfolios}
                empty={eligiblePortfolios?.length === 0}
                emptyMessage={t.serviceUi.noEligibleAlbums}
              />
              {eligiblePortfolios?.length ? (
                <div className="service-portfolio-options">
                  {eligiblePortfolios.map((album) => {
                    const checked = portfolioIds.includes(album.id);
                    return (
                      <label key={album.id} className="service-portfolio-option">
                        {album.coverUrl ? <img src={album.coverUrl} alt="" loading="lazy" /> : null}
                        <span>
                          {album.title}
                          {album.status === 'draft' && ` · ${t.portfolio.draft}`}
                        </span>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={task.isPending}
                          onChange={() =>
                            setSelectedPortfolios(
                              checked
                                ? portfolioIds.filter((id) => id !== album.id)
                                : [...portfolioIds, album.id],
                            )
                          }
                        />
                      </label>
                    );
                  })}
                </div>
              ) : null}
            </section>
          )}
        </Form>
        {additionalSettings}
      </div>
      <div className="package-form-footer">
        <Feedback error={task.error} success={task.isSuccess && !onDone ? t.saved : null} />
        <div className="package-form-actions">
          {!onQuote && (onCancel || onDone) && (
            <Action secondary disabled={task.isPending} onClick={onCancel ?? onDone}>
              {t.cancel}
            </Action>
          )}
          <Action
            type="submit"
            form={formId}
            pending={task.isPending}
            disabled={albumOpen || pendingAlbumPhotos}
          >
            {onQuote ? t.messaging.sendQuote : initial ? t.save : t.packages.create}
          </Action>
        </div>
      </div>
    </div>
  );
  return (
    <>
      {modalTitle && onDone ? (
        <Modal
          title={modalTitle}
          className="package-modal"
          onClose={onDone}
          closeDisabled={task.isPending}
        >
          {form}
        </Modal>
      ) : (
        form
      )}
      {!onQuote ? (
        <ServiceExampleAlbum
          studioId={studioId}
          genre={genre}
          open={albumOpen}
          album={albumDraft}
          onCreate={setAlbumDraft}
          onClose={() => setAlbumOpen(false)}
          onPhotosPendingChange={setPendingAlbumPhotos}
          onAttach={(id) => {
            setSelectedPortfolios((ids) => [...new Set([...(ids ?? portfolioIds), id])]);
            setAlbumDraft(undefined);
            setAlbumOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

type AlbumPhotoDraft = {
  id: string;
  file: File;
  preview: string;
  caption: string;
  tagIds: string[];
  provenance: Image['provenance'];
  error?: Error;
  attached?: boolean;
  cancelled?: boolean;
};

function ServiceExampleAlbum({
  studioId,
  genre,
  open,
  album,
  onCreate,
  onClose,
  onAttach,
  onPhotosPendingChange,
}: {
  studioId?: string;
  genre: Service['genre'];
  open: boolean;
  album?: Portfolio;
  onCreate: (album: Portfolio) => void;
  onClose: () => void;
  onAttach: (id: string) => void;
  onPhotosPendingChange: (pending: boolean) => void;
}) {
  const t = useStrings();
  const client = useQueryClient();
  const [title, setTitle] = useState('');
  const [photos, setPhotos] = useState<AlbumPhotoDraft[]>([]);
  const previewUrls = useRef(new Set<string>());
  const transfers = useRef(new Map<string, { storagePath: string; imageId?: string }>());
  const controllers = useRef(new Map<string, AbortController>());
  const [cancellable, setCancellable] = useState<string[]>([]);

  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      controllers.current.forEach((controller) => controller.abort());
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  function updatePhoto(id: string, changes: Partial<AlbumPhotoDraft>) {
    setPhotos((current) =>
      current.map((photo) =>
        photo.id === id
          ? { ...photo, error: clearPhotoFieldErrors(photo.error, changes), ...changes }
          : photo,
      ),
    );
  }
  function revokePreview(url: string) {
    URL.revokeObjectURL(url);
    previewUrls.current.delete(url);
  }
  const remove = useTask(async (photo: AlbumPhotoDraft) => {
    const imageId = transfers.current.get(photo.id)?.imageId;
    if (imageId) await api(`/v1/portfolio-images/${imageId}`, { method: 'DELETE' });
    transfers.current.delete(photo.id);
    revokePreview(photo.preview);
    const remaining = photos.filter((item) => item.id !== photo.id);
    setPhotos(remaining);
    onPhotosPendingChange(remaining.length > 0);
  });
  const saveAlbum = useTask(async () => {
    const candidates = photos.filter((photo) => !photo.attached);
    controllers.current = new Map(candidates.map((photo) => [photo.id, new AbortController()]));
    setCancellable(candidates.map((photo) => photo.id));
    candidates.forEach((photo) => updatePhoto(photo.id, { cancelled: false, error: undefined }));
    try {
      const checked = await runPhotoBatch(photos, async (p) => {
        if (p.attached) return;
        try {
          controllers.current.get(p.id)!.signal.throwIfAborted();
          await validatePhoto(p.file);
          controllers.current.get(p.id)!.signal.throwIfAborted();
        } catch (error) {
          if (!controllers.current.get(p.id)?.signal.aborted)
            updatePhoto(p.id, { error: error as Error });
          throw error;
        }
      });
      if (
        checked.some(
          (r, index) =>
            r.status === 'rejected' && !controllers.current.get(photos[index].id)?.signal.aborted,
        )
      )
        return;
      if (
        candidates.length &&
        !candidates.some((photo) => !controllers.current.get(photo.id)?.signal.aborted)
      )
        return;
      const input = portfolioInputSchema.parse({ title, description: '', genre, status: 'draft' });
      const draft =
        album ??
        (await post<Portfolio>(
          studioId ? `/v1/studios/${studioId}/portfolios` : '/v1/portfolios',
          input,
        ));
      if (!album) onCreate(draft);
      const results = await runPhotoBatch(photos, async (photo, sortOrder) => {
        if (photo.attached) return;
        const controller = controllers.current.get(photo.id)!;
        controller.signal.throwIfAborted();
        const stored = transfers.current.get(photo.id);
        const transfer = stored ?? {
          storagePath: (
            await upload(photo.file, 'portfolio-images', draft.id, undefined, {
              signal: controller.signal,
            })
          ).storagePath,
        };
        transfers.current.set(photo.id, transfer);
        controller.signal.throwIfAborted();
        if (stored?.imageId) return;
        controllers.current.delete(photo.id);
        setCancellable((ids) => ids.filter((id) => id !== photo.id));
        const image = await post<Image>(
          `/v1/portfolios/${draft.id}/images`,
          {
            storagePath: transfer.storagePath,
            caption: photo.caption,
            provenance: photo.provenance,
            tagIds: photo.tagIds,
            sortOrder,
          },
          photo.id,
        );
        transfers.current.set(photo.id, { storagePath: transfer.storagePath, imageId: image.id });
        updatePhoto(photo.id, { attached: true, error: undefined });
      });
      await refreshPortfolio(client, draft.id);
      results.forEach((result, index) => {
        if (
          result.status === 'rejected' &&
          !controllers.current.get(photos[index].id)?.signal.aborted
        )
          updatePhoto(photos[index].id, { error: result.reason });
      });
      if (results.some((r) => r.status === 'rejected')) return;
      photos.forEach((photo) => revokePreview(photo.preview));
      transfers.current.clear();
      setPhotos([]);
      setTitle('');
      onPhotosPendingChange(false);
      onAttach(draft.id);
    } finally {
      controllers.current.clear();
      setCancellable([]);
    }
  });
  const pending = saveAlbum.isPending || remove.isPending;
  const valid =
    title.trim() &&
    title.trim().length <= 120 &&
    !photos.some((photo) => mustReplace(photo.error)) &&
    photos.length > 0 &&
    photos.every((photo) => !isPhotoCaptionTooLong(photo.caption));
  return (
    <Modal
      open={open}
      title={t.portfolio.new}
      onClose={() => {
        if (!pending) onClose();
      }}
    >
      <div className="service-album-editor">
        <Form
          onSubmit={() => {
            if (valid && !pending) saveAlbum.mutate();
          }}
        >
          {cancellable.length > 0 && (
            <div className="service-album-actions">
              {cancellable.map((id) => {
                const photo = photos.find((item) => item.id === id);
                return photo ? (
                  <Action
                    key={id}
                    secondary
                    onClick={() => {
                      controllers.current.get(id)?.abort();
                      updatePhoto(id, { cancelled: true });
                      setCancellable((ids) => ids.filter((item) => item !== id));
                    }}
                  >{`${t.cancel} · ${photo.file.name}`}</Action>
                ) : null;
              })}
              {cancellable.length > 1 && (
                <Action
                  secondary
                  onClick={() => {
                    cancellable.forEach((id) => {
                      controllers.current.get(id)?.abort();
                      updatePhoto(id, { cancelled: true });
                    });
                    setCancellable([]);
                  }}
                >{`${t.cancel} (${cancellable.length})`}</Action>
              )}
            </div>
          )}
          <fieldset className="photo-upload-fields" disabled={pending}>
            <div className="service-album-name-and-files">
              <Field
                label={t.portfolio.name}
                disabled={Boolean(album)}
                error={title.trim().length > 120 ? t.errors.invalid_input : undefined}
                value={title}
                onChange={setTitle}
                required
              />
              <FilePicker
                label={t.portfolio.upload}
                required
                multiple
                onFiles={(files) => {
                  const selected = files.map((file) => {
                    const preview = URL.createObjectURL(file);
                    previewUrls.current.add(preview);
                    return {
                      id: crypto.randomUUID(),
                      file,
                      preview,
                      caption: '',
                      tagIds: [],
                      provenance: 'captured' as const,
                    };
                  });
                  setPhotos((current) => [...current, ...selected]);
                  onPhotosPendingChange(true);
                }}
              />
            </div>
            {photos.length ? (
              <div className="photo-upload-grid">
                {photos.map((photo) => (
                  <article
                    className="photo-upload-card"
                    key={photo.id}
                    aria-label={photo.file.name}
                  >
                    <img src={photo.preview} alt={photo.caption || photo.file.name} />
                    <Tooltip
                      content={<span className="photo-full-filename">{photo.file.name}</span>}
                      touchTrigger="tap"
                    >
                      <span tabIndex={0}>
                        <PhotoFilename name={photo.file.name} />
                      </span>
                    </Tooltip>
                    <fieldset className="photo-upload-fields" disabled={photo.attached}>
                      <PhotoFields
                        value={photo}
                        error={photo.error}
                        onChange={(changes) => updatePhoto(photo.id, changes)}
                      />
                      <CopyPhotoInfo
                        photos={photos}
                        source={photo}
                        onCopy={(key) =>
                          setPhotos((items) => fillMissingPhotoInfo(items, photo, key))
                        }
                      />
                    </fieldset>
                    {photoSubmitError(photo.error) && (
                      <div className="portfolio-file-error">
                        <Feedback error={photoSubmitError(photo.error)} />
                      </div>
                    )}
                    {photo.cancelled && <p role="status">{t.statuses.cancelled}</p>}
                    <Action
                      secondary
                      disabled={pending}
                      onClick={() => {
                        if (!photo.attached || window.confirm(t.workspaceUi.deletePhoto + '?'))
                          remove.mutate(photo);
                      }}
                    >
                      {photo.attached ? t.workspaceUi.deletePhoto : t.site.removeFile}
                    </Action>
                  </article>
                ))}
              </div>
            ) : null}
          </fieldset>
          <Feedback error={saveAlbum.error ?? remove.error} />
          <div className="service-album-actions">
            <BackControl onClick={onClose} disabled={pending} label={t.serviceUi.backToPackage} />
            <Action type="submit" disabled={!valid || pending} pending={saveAlbum.isPending}>
              {t.workspaceUi.saveExampleAlbum}
            </Action>
          </div>
        </Form>
      </div>
    </Modal>
  );
}
export function ProfileForm({ profile }: { profile: Profile }) {
  const t = useStrings();
  const fields = useRef<HTMLFieldSetElement>(null);
  const [name, setName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.userName);
  const [saved, setSaved] = useState({
    displayName: profile.displayName,
    userName: profile.userName,
  });
  const [attempted, setAttempted] = useState(false);
  const parsed = profileInputSchema.safeParse({ displayName: name, userName: username });
  const changed =
    name.trim() !== saved.displayName || username.trim().toLowerCase() !== saved.userName;
  const task = useMutation({
    mutationFn: (input: { displayName: string; userName: string }) =>
      patch<Profile>('/v1/me', input),
    onSuccess: (updated) => {
      setName(updated.displayName);
      setUsername(updated.userName);
      setSaved({ displayName: updated.displayName, userName: updated.userName });
      setAttempted(false);
    },
  });
  const usernameTaken =
    task.error instanceof RequestError && task.error.reason === 'user_name_taken';
  const invalidField = (field: 'displayName' | 'userName') =>
    attempted && !parsed.success && parsed.error.issues.some((issue) => issue.path[0] === field);
  return (
    <Form
      onSubmit={() => {
        if (!changed || task.isPending) return;
        setAttempted(true);
        if (!parsed.success) {
          const autocomplete =
            parsed.error.issues[0].path[0] === 'displayName' ? 'nickname' : 'username';
          fields.current
            ?.querySelector<HTMLInputElement>(`input[autocomplete="${autocomplete}"]`)
            ?.focus();
          return;
        }
        task.mutate(parsed.data);
      }}
    >
      <fieldset ref={fields} className="settings-fields settings-names" disabled={task.isPending}>
        <Field
          label={t.displayName}
          value={name}
          onChange={(value) => {
            setName(value);
            task.reset();
          }}
          description={t.profileUi.displayNameHint}
          error={invalidField('displayName') ? t.profileUi.displayNameInvalid : undefined}
          autoComplete="nickname"
          required
          disabled={task.isPending}
        />
        <Field
          label={t.userName}
          value={username}
          onChange={(value) => {
            setUsername(value);
            task.reset();
          }}
          description={t.profileUi.usernameHint}
          error={
            usernameTaken
              ? t.errors.user_name_taken
              : invalidField('userName')
                ? t.profileUi.usernameHint
                : undefined
          }
          autoComplete="username"
          required
          disabled={task.isPending}
        />
      </fieldset>
      <Feedback
        error={usernameTaken ? null : task.error}
        success={task.isSuccess ? t.saved : null}
      />
      <div className="profile-update-action">
        <Action type="submit" pending={task.isPending} disabled={!changed}>
          {t.save}
        </Action>
        {changed ? (
          <Action
            secondary
            disabled={task.isPending}
            onClick={() => {
              setName(saved.displayName);
              setUsername(saved.userName);
              setAttempted(false);
              task.reset();
            }}
          >
            {t.cancel}
          </Action>
        ) : null}
      </div>
    </Form>
  );
}
