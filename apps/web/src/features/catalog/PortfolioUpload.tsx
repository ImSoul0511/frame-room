import { useEffect, useRef, useState } from 'react';
import { ApprovedPhotoPicker, type ApprovedPhoto } from '../booking/ApprovedPhotoPicker';
import { AlbumPhotoCarousel } from './AlbumPhotoCarousel';
import { useQueryClient } from '@tanstack/react-query';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { PhotoFilename } from './PhotoFilename';
import { clearPhotoFieldErrors, isPhotoCaptionTooLong, photoSubmitError } from './photo-metadata';
import { FittedImage } from '../../components/FittedImage';
import { Action, Feedback, FilePicker, Form, Modal } from '../../components/ui';
import { mustReplace, validatePhoto, type LocalPhoto } from './portfolio-drafts';
import { post, upload, RequestError } from '../../lib/api';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Image } from '../../lib/types';
import { refreshPortfolio, runPhotoBatch } from './photo-batch';
import { CopyPhotoInfo, fillMissingPhotoInfo, PhotoFields } from './PhotoFields';

type Draft = LocalPhoto & { preview: string; error?: Error };
export function snapshotPhotos(drafts: Draft[]): LocalPhoto[] {
  return drafts.map(({ id, file, caption, provenance, tagIds, sortOrder, storagePath, error }) => ({
    id,
    file,
    caption,
    provenance,
    tagIds,
    sortOrder,
    storagePath,
    ...(error instanceof RequestError && {
      failure: error.reason,
      failureStatus: error.status,
      failureDetails: error.details.map(({ field, reason }) => ({ field, reason })),
    }),
  }));
}

export function usePortfolioSelection(photos: Image[] = []) {
  const client = useQueryClient();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const [completed, setCompleted] = useState(0);
  // A failed first file can be retried after later files have already been attached.
  const nextOrder = useRef(0);
  const previews = useRef(new Set<string>());
  const selected = drafts.find(({ id }) => id === selectedId);
  const mounted = useRef(true);
  const [saved, setSaved] = useState(0);
  const controllers = useRef(new Map<string, AbortController>());
  const [cancellable, setCancellable] = useState<string[]>([]);

  useEffect(() => {
    const urls = previews.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      controllers.current.forEach((controller) => controller.abort());
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  function release(preview: string) {
    URL.revokeObjectURL(preview);
    previews.current.delete(preview);
  }

  function restore(photos: LocalPhoto[], count: number) {
    const items = photos.map((photo) => {
      const preview = URL.createObjectURL(photo.file);
      previews.current.add(preview);
      return {
        ...photo,
        preview,
        error: photo.failure
          ? new RequestError(photo.failureStatus ?? 400, photo.failure, photo.failureDetails)
          : undefined,
      };
    });
    setDrafts(items);
    setSelectedId(items.find((photo) => photo.error)?.id);
    setSaved(count);
    nextOrder.current = Math.max(count + photos.length, ...photos.map((p) => p.sortOrder + 1));
  }
  function close() {
    nextOrder.current = 0;
    drafts.forEach(({ preview }) => release(preview));
    setSaved(0);
    setDrafts([]);
    setSelectedId(undefined);
  }

  function edit(id: string, changes: Partial<Draft>) {
    setDrafts((previous) =>
      previous.map((draft) =>
        draft.id === id
          ? { ...draft, error: clearPhotoFieldErrors(draft.error, changes), ...changes }
          : draft,
      ),
    );
  }

  function addFiles(files: File[]) {
    if (!drafts.length) {
      setSaved(0);
      setCompleted(0);
    }
    const start = Math.max(
      nextOrder.current,
      photos.reduce((max, photo) => Math.max(max, photo.sortOrder ?? 0), -1) + 1,
    );
    nextOrder.current = start + files.length;
    const additional = files.map((file, index): Draft => {
      const preview = URL.createObjectURL(file);
      previews.current.add(preview);
      return {
        id: crypto.randomUUID(),
        file,
        preview,
        sortOrder: start + index,
        caption: '',
        provenance: 'captured',
        tagIds: [],
      };
    });
    setDrafts((previous) => [...previous, ...additional]);
  }

  function remove(draft: Draft) {
    release(draft.preview);
    setDrafts((previous) => previous.filter(({ id }) => id !== draft.id));
    setSelectedId(undefined);
  }

  function cancel(id: string) {
    controllers.current.get(id)?.abort();
  }

  const [checking, setChecking] = useState(false);
  async function validate() {
    setCompleted(0);
    setChecking(true);
    try {
      const results = await runPhotoBatch(drafts, async (draft) => {
        if (draft.storagePath) return;
        try {
          await validatePhoto(draft.file);
        } catch (error) {
          edit(draft.id, { error: error as Error });
          throw error;
        }
      });
      if (!mounted.current) return false;
      const firstFailure = results.findIndex((r) => r.status === 'rejected');
      if (firstFailure >= 0) setSelectedId(drafts[firstFailure].id);
      return firstFailure < 0;
    } finally {
      setChecking(false);
    }
  }
  function cover(id: string) {
    setDrafts((items) => {
      const order = items.map((i) => i.sortOrder).sort((a, b) => a - b);
      return [...items.filter((i) => i.id === id), ...items.filter((i) => i.id !== id)].map(
        (d, i) => ({ ...d, sortOrder: order[i] }),
      );
    });
  }
  async function submit(
    portfolioId: string,
    checkpoint?: (remaining: LocalPhoto[], saved: number) => void,
  ) {
    const remaining = new Map(drafts.map((d) => [d.id, d]));
    const cancelled = new Set<string>();
    controllers.current = new Map(drafts.map((d) => [d.id, new AbortController()]));
    setCancellable(drafts.map((d) => d.id));
    const checkpointNow = () =>
      checkpoint?.(
        snapshotPhotos([...remaining.values()]),
        saved + drafts.length - remaining.size - cancelled.size,
      );
    setCompleted(0);
    const results = await runPhotoBatch(drafts, async (draft) => {
      if (!mounted.current) return;
      let storagePath = draft.storagePath;
      const controller = controllers.current.get(draft.id)!;
      try {
        controller.signal.throwIfAborted();
        storagePath ??= (
          await upload(draft.file, 'portfolio-images', portfolioId, undefined, {
            signal: controller.signal,
          })
        ).storagePath;
        controller.signal.throwIfAborted();
        remaining.set(draft.id, { ...draft, storagePath });
        checkpointNow();
        controllers.current.delete(draft.id);
        setCancellable((items) => items.filter((id) => id !== draft.id));
        const { caption, provenance, sortOrder, tagIds } = draft;
        await post(
          `/v1/portfolios/${portfolioId}/images`,
          {
            storagePath,
            caption,
            provenance,
            sortOrder,
            tagIds,
          },
          draft.id,
        );
        remaining.delete(draft.id);
        setCompleted((count) => count + 1);
        checkpointNow();
      } catch (error) {
        controllers.current.delete(draft.id);
        setCancellable((items) => items.filter((id) => id !== draft.id));
        if (controller.signal.aborted) {
          cancelled.add(draft.id);
          remaining.delete(draft.id);
          checkpointNow();
          throw error;
        }
        if (error instanceof RequestError && error.reason === 'file_not_found')
          storagePath = undefined;
        remaining.set(draft.id, { ...draft, storagePath, error: error as Error });
        checkpointNow();
        edit(draft.id, { storagePath, error: error as Error });
        throw error;
      }
    });
    await refreshPortfolio(client, portfolioId);
    if (!mounted.current) return false;
    const succeeded = new Set<string>();
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        succeeded.add(drafts[index].id);
        release(drafts[index].preview);
      }
    });
    const firstFailure = results.findIndex(
      (result, index) => result.status === 'rejected' && !cancelled.has(drafts[index].id),
    );
    setSelectedId(firstFailure >= 0 ? drafts[firstFailure].id : undefined);
    setSaved((count) => count + succeeded.size);
    drafts.filter((draft) => cancelled.has(draft.id)).forEach((draft) => release(draft.preview));
    setDrafts((previous) => previous.filter(({ id }) => !succeeded.has(id) && !cancelled.has(id)));
    return mounted.current && cancelled.size === 0 && succeeded.size === drafts.length;
  }
  return {
    drafts,
    restore,
    checking,
    validate,
    cover,
    selected,
    completed,
    saved,
    setSelectedId,
    edit,
    close,
    addFiles,
    remove,
    cancel,
    cancellable,
    submit,
    invalid:
      checking ||
      drafts.some(({ caption, error }) => mustReplace(error) || isPhotoCaptionTooLong(caption)),
    blocked: drafts.some((draft) => mustReplace(draft.error)),
    copyInfo: (key: Parameters<typeof fillMissingPhotoInfo>[2]) => {
      if (selected) setDrafts((items) => fillMissingPhotoInfo(items, selected, key));
    },
    failed: drafts.some(({ error }) => error && !mustReplace(error)),
  };
}

export function PortfolioSelection({
  selection,
  pending,
  hideCount = false,
  allowCover = false,
  hideThumbnails = false,
  hideFields = false,
}: {
  hideFields?: boolean;
  hideThumbnails?: boolean;
  hideCount?: boolean;
  allowCover?: boolean;
  selection: ReturnType<typeof usePortfolioSelection>;
  pending: boolean;
}) {
  const t = useStrings();
  const { drafts, selected, completed, saved, setSelectedId, edit } = selection;
  if (!drafts.length) return null;
  return (
    <>
      {!hideThumbnails && (
        <>
          <div className="portfolio-selection-head">
            {!hideCount && (
              <strong>
                {drafts.length} {t.profileUi.photos}
              </strong>
            )}
            {!pending ? <span className="muted">{t.portfolio.editSelection}</span> : null}
          </div>
          <div className="portfolio-upload-thumbnails">
            {drafts.map((draft) => {
              const attention = Boolean(draft.error) || isPhotoCaptionTooLong(draft.caption);
              return (
                <div className="portfolio-upload-item" key={draft.id}>
                  <Tooltip
                    content={<span className="photo-full-filename">{draft.file.name}</span>}
                    touchTrigger="tap"
                  >
                    <button
                      type="button"
                      disabled={pending}
                      aria-pressed={draft.id === selected?.id}
                      aria-label={draft.file.name}
                      aria-describedby={attention ? 'photo-attention-' + draft.id : undefined}
                      onClick={() =>
                        setSelectedId(draft.id === selected?.id ? undefined : draft.id)
                      }
                    >
                      <span className="photo-upload-thumbnail-frame">
                        <FittedImage src={draft.preview} alt="" />
                        {allowCover && drafts[0] === draft && (
                          <small className="photo-badge">{t.site.cover}</small>
                        )}
                        {(draft.caption ||
                          draft.tagIds.length > 0 ||
                          draft.provenance !== 'captured') && (
                          <small className="photo-edited" title={t.site.changed}>
                            ✓
                          </small>
                        )}
                        {attention && (
                          <small className="photo-badge photo-needs-attention" aria-hidden="true">
                            !
                          </small>
                        )}
                      </span>
                      <PhotoFilename name={draft.file.name} />
                      {attention && (
                        <span id={'photo-attention-' + draft.id} className="sr-only">
                          {t.portfolio.photoNeedsAttention}
                        </span>
                      )}
                    </button>
                  </Tooltip>
                  {!pending && (
                    <button
                      type="button"
                      className="portfolio-remove-item"
                      aria-label={`${t.site.removeFile}: ${draft.file.name}`}
                      onClick={() => selection.remove(draft)}
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      {selected && !pending && !hideFields ? (
        <fieldset key={selected.id} className="photo-upload-fields" aria-label={selected.file.name}>
          <PhotoFields
            value={selected}
            error={selected.error}
            onChange={(changes) => edit(selected.id, changes)}
          />
          {photoSubmitError(selected.error) && (
            <div className="portfolio-file-error">
              <Feedback error={photoSubmitError(selected.error)} />
              {mustReplace(selected.error) && (
                <a className="text-button" href="/support" target="_blank" rel="noreferrer">
                  {t.site.supportShort}
                </a>
              )}
            </div>
          )}
          <div className="row wrap">
            <CopyPhotoInfo photos={drafts} source={selected} onCopy={selection.copyInfo} />
            {allowCover && drafts[0] !== selected && (
              <Action secondary onClick={() => selection.cover(selected.id)}>
                {t.site.useCover}
              </Action>
            )}
            <Action
              secondary
              onClick={() => {
                selection.remove(selected);
              }}
            >
              {t.site.removeFile}
            </Action>
          </div>
        </fieldset>
      ) : null}
      {pending ? (
        <div role="status">
          {selection.checking ? (
            t.site.checking
          ) : (
            <>
              {t.portfolio.uploadingSelection} · {t.site.photoSaved}{' '}
              {Math.min(completed, drafts.length)}/{drafts.length}
              <progress className="portfolio-progress" max={drafts.length} value={completed} />
            </>
          )}
          {selection.cancellable.map((id) => {
            const draft = drafts.find((item) => item.id === id);
            return draft ? (
              <div key={id}>
                {draft.file.name}{' '}
                <Action secondary onClick={() => selection.cancel(id)}>
                  {t.cancel}
                </Action>
              </div>
            ) : null;
          })}
          {selection.cancellable.length > 1 && (
            <Action
              secondary
              onClick={() => selection.cancellable.forEach(selection.cancel)}
            >{`${t.cancel} (${selection.cancellable.length})`}</Action>
          )}
        </div>
      ) : (
        <>
          {selection.blocked && <p role="status">{t.site.removeBlocked}</p>}
          {saved ? (
            <p role="status">
              {t.portfolio.savedPhotos} {saved}
            </p>
          ) : null}
        </>
      )}
    </>
  );
}

export function PortfolioUpload({
  portfolioId,
  photos,
  studioId,
  allowApproved = false,
}: {
  portfolioId: string;
  photos: Image[];
  studioId?: string;
  allowApproved?: boolean;
}) {
  const t = useStrings();
  const client = useQueryClient();
  const selection = usePortfolioSelection(photos);
  const [approved, setApproved] = useState<ApprovedPhoto[]>([]);
  const sources = useApi<(ApprovedPhoto & { imageId: string })[]>(
    '/v1/me/portfolios/' + portfolioId + '/approved-photos',
    allowApproved,
  );
  const attached =
    sources.data?.filter((source) => photos.some((photo) => photo.id === source.imageId)) ?? [];
  const [open, setOpen] = useState(false);
  const batch = useTask(async () => {
    if (
      selection.drafts.length &&
      (!(await selection.validate()) || !(await selection.submit(portfolioId)))
    )
      return;
    try {
      for (const photo of approved) {
        await post(
          '/v1/bookings/' + photo.bookingId + '/deliveries/' + photo.deliveryId + '/portfolio',
          {
            action: 'copy',
            portfolioId,
            studioId,
            photo: photo.info,
          },
        );
        setApproved((items) => items.filter((item) => item.deliveryId !== photo.deliveryId));
      }
      setOpen(false);
      selection.close();
    } finally {
      await Promise.all([
        refreshPortfolio(client, portfolioId),
        client.invalidateQueries({
          predicate: ({ queryKey }) => {
            const path = queryKey[2];
            return (
              typeof path === 'string' &&
              (path.startsWith('/v1/me/portfolio-bookings') ||
                approved.some((photo) =>
                  path.startsWith('/v1/bookings/' + photo.bookingId + '/workspace'),
                ))
            );
          },
        }),
      ]);
    }
  });
  const pending = batch.isPending;
  const invalid =
    selection.invalid ||
    approved.some((photo) => photo.info && isPhotoCaptionTooLong(photo.info.caption));
  const close = () => {
    if (pending) return;
    setOpen(false);
    selection.close();
    setApproved([]);
    batch.reset();
  };
  const picker = (
    <FilePicker
      label={t.portfolio.upload}
      multiple
      disabled={pending}
      onFiles={(files) => {
        selection.addFiles(files);
        setOpen(true);
        batch.reset();
      }}
    />
  );
  const approvedPicker = allowApproved && (
    <ApprovedPhotoPicker
      hidePreview
      studioId={studioId}
      value={approved}
      attached={attached}
      onChange={setApproved}
      disabled={pending || sources.isPending}
      onDone={() => setOpen(true)}
    />
  );
  return (
    <>
      <div className="row wrap portfolio-upload-actions">
        {picker}
        {approvedPicker}
        {allowApproved && <Feedback error={sources.error} />}
      </div>
      {open && (selection.drafts.length > 0 || approved.length > 0) && (
        <Modal title={t.portfolio.upload} onClose={close}>
          <Form
            onSubmit={() => {
              if (!pending && !invalid) batch.mutate();
            }}
          >
            <AlbumPhotoCarousel
              selection={selection}
              approvedPhotos={approved}
              onApprovedChange={setApproved}
              studioId={studioId}
              pending={pending}
            />
            <PortfolioSelection hideThumbnails hideFields selection={selection} pending={pending} />
            <Feedback error={batch.error} />
            <div className="row wrap portfolio-upload-actions">
              <Action type="submit" pending={pending} disabled={invalid}>
                {selection.failed ? t.portfolio.retryUpload : t.portfolio.uploadSelection}
              </Action>
              {picker}
              {approvedPicker}
              <Action secondary disabled={pending} onClick={close}>
                {t.cancel}
              </Action>
            </div>
          </Form>
        </Modal>
      )}
    </>
  );
}
