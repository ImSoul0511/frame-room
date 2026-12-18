import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { PhotoFilename } from './PhotoFilename';
import { clearPhotoFieldErrors, isPhotoCaptionTooLong, photoSubmitError } from './photo-metadata';
import { FittedImage } from '../../components/FittedImage';
import { Action, Feedback, FilePicker, Form, Modal } from '../../components/ui';
import { mustReplace, validatePhoto, type LocalPhoto } from './portfolio-drafts';
import { post, upload, RequestError } from '../../lib/api';
import { useTask } from '../../lib/hooks';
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

  useEffect(() => {
    const urls = previews.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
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
    const checkpointNow = () =>
      checkpoint?.(snapshotPhotos([...remaining.values()]), saved + drafts.length - remaining.size);
    setCompleted(0);
    const results = await runPhotoBatch(drafts, async (draft) => {
      if (!mounted.current) return;
      let storagePath = draft.storagePath;
      try {
        storagePath ??= (await upload(draft.file, 'portfolio-images', portfolioId)).storagePath;
        remaining.set(draft.id, { ...draft, storagePath });
        checkpointNow();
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
    const firstFailure = results.findIndex((result) => result.status === 'rejected');
    setSelectedId(firstFailure >= 0 ? drafts[firstFailure].id : undefined);
    setSaved((count) => count + succeeded.size);
    setDrafts((previous) => previous.filter(({ id }) => !succeeded.has(id)));
    return mounted.current && succeeded.size === drafts.length;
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
}: {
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
            <Tooltip
              key={draft.id}
              content={<span className="photo-full-filename">{draft.file.name}</span>}
              touchTrigger="tap"
            >
              <button
                type="button"
                disabled={pending}
                aria-pressed={draft.id === selected?.id}
                aria-label={draft.file.name}
                aria-describedby={attention ? 'photo-attention-' + draft.id : undefined}
                onClick={() => setSelectedId(draft.id === selected?.id ? undefined : draft.id)}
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
          );
        })}
      </div>
      {selected && !pending ? (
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

export function PortfolioUpload({ portfolioId, photos }: { portfolioId: string; photos: Image[] }) {
  const t = useStrings();
  const selection = usePortfolioSelection(photos);
  const batch = useTask(async () => (await selection.validate()) && selection.submit(portfolioId));
  const pending = batch.isPending;
  const picker = (
    <FilePicker
      label={t.portfolio.upload}
      multiple
      disabled={pending}
      onFiles={selection.addFiles}
    />
  );
  return selection.drafts.length ? (
    <Modal
      title={t.portfolio.upload}
      onClose={() => {
        if (!pending) selection.close();
      }}
    >
      <Form
        onSubmit={() => {
          if (!pending && !selection.invalid) batch.mutate();
        }}
      >
        <PortfolioSelection selection={selection} pending={pending} />
        <div className="row wrap">
          <Action type="submit" pending={pending} disabled={selection.invalid}>
            {selection.failed ? t.portfolio.retryUpload : t.portfolio.uploadSelection}
          </Action>
          {picker}
          <Action secondary disabled={pending} onClick={selection.close}>
            {t.cancel}
          </Action>
        </div>
      </Form>
    </Modal>
  ) : (
    picker
  );
}
