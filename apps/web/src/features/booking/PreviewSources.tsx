import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { driveFolderId, driveShareUrlSchema, galleryDriveUrlSchema } from '@frameroom/shared';
import { Action, Feedback, Field, FilePicker, Form, Modal } from '../../components/ui';
import { isServiceUnavailable, patch, post, RequestError, upload } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { env } from '../../lib/env';
import { listDrivePreviews, downloadDrivePreview } from './drive-previews';
import { matchesWorkspace } from './use-booking-workspace';

type PreviewFile = {
  name: string;
  load: (signal: AbortSignal) => Promise<File>;
  submissionId: string;
  path?: string;
  replaceLink?: { id: string; url: string };
};
type FailedPreview = { photo: PreviewFile; error: Error };

export function PreviewSources({
  bookingId,
  round,
  sources,
  driveOnly = false,
  delivery = false,
  disabled = false,
  children,
  onBusyChange,
}: {
  bookingId: string;
  round: number;
  driveOnly?: boolean;
  delivery?: boolean;
  disabled?: boolean;
  children?: ReactNode;
  sources: { id?: string; url: string; label?: string; selectedNames: string[] }[];
  onBusyChange?: (busy: boolean) => void;
}) {
  const t = useStrings();
  const foldersOnly = !delivery && round === 1;
  const addLink = foldersOnly ? t.workspaceUi.addDriveFolder : t.workspaceUi.addDriveLink;
  const changeLink = foldersOnly ? t.workspaceUi.changeDriveFolder : t.workspaceUi.changeDriveLink;
  const client = useQueryClient();
  const [sourceId, setSourceId] = useState<string>();
  const [editingDrive, setEditingDrive] = useState(false);
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [completed, setCompleted] = useState(0);
  const [failures, setFailures] = useState<FailedPreview[]>([]);
  const queue = useRef(new Map<string, AbortController>());
  const [cancelled, setCancelled] = useState<string[]>([]);
  const [registering, setRegistering] = useState(false);
  useEffect(() => {
    const pending = queue.current;
    return () => {
      for (const controller of pending.values()) controller.abort();
    };
  }, []);
  const cancel = (id?: string) => {
    const removed: string[] = [];
    for (const [key, controller] of queue.current) {
      if ((!id || key === id) && !controller.signal.aborted) {
        controller.abort();
        removed.push(key);
      }
    }
    setCancelled((previous) => [...previous, ...removed]);
  };
  const refresh = () =>
    client.invalidateQueries({
      predicate: ({ queryKey }) => matchesWorkspace(queryKey[2], bookingId),
    });
  const drive = useTask(async (value: string | null) => {
    await patch(`/v1/bookings/${bookingId}/${delivery ? 'delivery-drive' : 'gallery-drive'}`, {
      url: value,
      ...(delivery ? { id: sourceId } : { add: !sourceId, sourceId }),
      round,
      label,
    });
    await refresh();
    setEditingDrive(false);
  });
  const batch = useTask(async (photos: PreviewFile[]) => {
    const failed: FailedPreview[] = [];
    let incomplete = false;
    for (const [index, photo] of photos.entries()) {
      const controller = queue.current.get(photo.submissionId)!;
      let path = photo.path;
      try {
        controller.signal.throwIfAborted();
        path ??= (
          await upload(
            await photo.load(controller.signal),
            'gallery-previews',
            bookingId,
            round > 1 ? round : undefined,
            {
              signal: controller.signal,
            },
          )
        ).storagePath;
        controller.signal.throwIfAborted();
        queue.current.delete(photo.submissionId);
        setRegistering(true);
        await post(
          `/v1/bookings/${bookingId}/gallery-images`,
          {
            storagePath: path,
            round,
            caption: photo.name.slice(0, 300),
          },
          photo.submissionId,
        );
      } catch (error) {
        if (controller.signal.aborted) {
          incomplete = true;
          continue;
        }
        const failure = error instanceof Error ? error : new Error(String(error));
        failed.push({ photo: { ...photo, path }, error: failure });
        if (
          isServiceUnavailable(failure) ||
          (failure instanceof RequestError && failure.status === 429)
        ) {
          for (const remaining of photos.slice(index + 1)) {
            if (!queue.current.get(remaining.submissionId)?.signal.aborted)
              failed.push({ photo: remaining, error: failure });
            else incomplete = true;
          }
          break;
        }
      } finally {
        queue.current.delete(photo.submissionId);
        setRegistering(false);
        setCompleted(index + 1);
      }
    }
    queue.current.clear();
    // Partial Drive imports must never remove the original folder on retry.
    setFailures(
      incomplete
        ? failed.map(({ photo, error }) => ({ photo: { ...photo, replaceLink: undefined }, error }))
        : failed,
    );
    try {
      if (!incomplete && !failed.length && photos[0]?.replaceLink) {
        await patch(`/v1/bookings/${bookingId}/gallery-drive`, {
          url: null,
          round,
          sourceId: photos[0].replaceLink.id,
          expectedUrl: photos[0].replaceLink.url,
        });
      }
    } finally {
      await refresh();
    }
  });
  const start = (photos: PreviewFile[]) => {
    if (batch.isPending || queue.current.size) return;
    for (const photo of photos) queue.current.set(photo.submissionId, new AbortController());
    batch.reset();
    setCancelled([]);
    setCompleted(0);
    setFailures([]);
    batch.mutate(photos);
  };
  const driveKey = env.VITE_GOOGLE_DRIVE_API_KEY;
  const canImport = foldersOnly && !driveOnly && Boolean(driveKey);
  const listing = useTask(async (link: string) => {
    if (!driveKey) return;
    const photos = await listDrivePreviews(link, driveKey);
    if (!photos.length) return 0;
    setEditingDrive(false);
    start(
      photos.map((photo) => ({
        name: photo.name,
        load: (signal) =>
          downloadDrivePreview(photo, driveKey, signal).catch(() => {
            throw new Error(t.workspaceUi.driveImportFailed);
          }),
        submissionId: crypto.randomUUID(),
        replaceLink: sourceId ? { id: sourceId, url: link } : undefined,
      })),
    );
    return photos.length;
  });
  const busy = listing.isPending || batch.isPending || drive.isPending || failures.length > 0;
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);

  const parsed = (foldersOnly ? galleryDriveUrlSchema : driveShareUrlSchema).safeParse(url);
  const duplicate =
    parsed.success &&
    sources.some(
      (source) =>
        (!sourceId || source.id !== sourceId) &&
        driveFolderId(source.url) === driveFolderId(parsed.data),
    );
  return (
    <div className="preview-sources">
      <div className="row wrap">
        {!driveOnly && !delivery && (
          <FilePicker
            label={t.workspaceUi.uploadPreviewSet}
            multiple
            disabled={disabled || busy}
            onFiles={(files) =>
              start(
                files.map((file) => ({
                  name: file.name,
                  load: async () => file,
                  submissionId: crypto.randomUUID(),
                })),
              )
            }
          />
        )}
        <Action
          secondary
          disabled={disabled || busy}
          onClick={() => {
            drive.reset();
            listing.reset();
            const existing = delivery ? sources[0] : undefined;
            setSourceId(existing?.id);
            setUrl(existing?.url ?? '');
            setLabel(existing?.label ?? '');
            setEditingDrive(true);
          }}
        >
          {delivery && sources.length ? changeLink : addLink}
        </Action>
        {children}
      </div>
      {sources.map((source) => (
        <div key={source.id ?? source.url} className="preview-drive">
          <div className="row wrap">
            <a className="button-link" href={source.url} target="_blank" rel="noreferrer">
              {foldersOnly ? t.workspaceUi.openDriveFolder : t.workspaceUi.openDriveLink}
              {(source.label || sources.length > 1) &&
                ` · ${source.label || driveFolderId(source.url)}`}
            </a>
            {source.id && !delivery && (
              <Action
                secondary
                disabled={disabled || busy}
                onClick={() => {
                  drive.reset();
                  listing.reset();
                  setSourceId(source.id);
                  setUrl(source.url);
                  setLabel(source.label ?? '');
                  setEditingDrive(true);
                }}
              >
                {changeLink}
              </Action>
            )}
          </div>
          {source.selectedNames.length > 0 && (
            <p>
              {t.workspaceUi.driveSelectedPhotos} {source.selectedNames.join(', ')}
            </p>
          )}
        </div>
      ))}
      {batch.isPending ? (
        <div className="preview-queue">
          <p role="status">
            {t.workspaceUi.uploadingPreviewSet} {completed}/{batch.variables.length}
          </p>
          <Action secondary onClick={() => cancel()}>
            {t.workspaceUi.cancelUploads}
          </Action>
          <ul>
            {batch.variables.map(({ submissionId, name }, index) =>
              index < completed || cancelled.includes(submissionId) ? null : (
                <li key={submissionId}>
                  <span>{name}</span>
                  {index === completed && registering ? (
                    t.workspaceUi.registeringFile
                  ) : (
                    <>
                      {index === completed ? (
                        <progress aria-label={name} />
                      ) : (
                        <small>{t.workspaceUi.queuedUpload}</small>
                      )}
                      <Action secondary onClick={() => cancel(submissionId)}>
                        {t.cancel}
                      </Action>
                    </>
                  )}
                </li>
              ),
            )}
          </ul>
        </div>
      ) : null}
      {cancelled.length > 0 && (
        <p role="status">
          {t.statuses.cancelled} · {cancelled.length}
        </p>
      )}
      <Feedback error={batch.error} />
      {failures.length ? (
        <div>
          <Feedback error={failures[0].error} />
          {failures.map(({ photo }) => (
            <div className="row wrap" key={photo.submissionId}>
              <span>{photo.name}</span>
              <Action
                secondary
                onClick={() =>
                  setFailures((previous) =>
                    previous
                      .filter((item) => item.photo !== photo)
                      .map((item) => ({
                        ...item,
                        photo: { ...item.photo, replaceLink: undefined },
                      })),
                  )
                }
              >
                {t.site.removeFile}
              </Action>
            </div>
          ))}
          <div className="row wrap">
            <Action secondary onClick={() => start(failures.map(({ photo }) => photo))}>
              {t.workspaceUi.retryPhotoUpload}
            </Action>
            <Action secondary onClick={() => setFailures([])}>
              {t.workspaceUi.skipFailedPhotos}
            </Action>
          </div>
        </div>
      ) : null}
      {editingDrive ? (
        <Modal
          title={sourceId ? changeLink : addLink}
          pending={drive.isPending || listing.isPending}
          onClose={() => setEditingDrive(false)}
        >
          <Form
            onSubmit={() =>
              parsed.success &&
              !duplicate &&
              !drive.isPending &&
              !listing.isPending &&
              drive.mutate(parsed.data)
            }
          >
            <Field
              label={foldersOnly ? t.workspaceUi.driveFolderLink : t.workspaceUi.driveLink}
              required
              value={url}
              disabled={listing.isPending}
              onChange={(value) => {
                listing.reset();
                setUrl(value);
              }}
              error={
                duplicate
                  ? foldersOnly
                    ? t.workspaceUi.duplicateDriveFolder
                    : t.workspaceUi.duplicateDriveLink
                  : url && !parsed.success
                    ? foldersOnly
                      ? t.workspaceUi.invalidDriveFolder
                      : t.workspaceUi.invalidDriveLink
                    : undefined
              }
            />
            <Field
              label={foldersOnly ? t.workspaceUi.folderName : t.workspaceUi.driveLinkLabel}
              value={label}
              onChange={(value) => setLabel(value.slice(0, 120))}
            />
            {foldersOnly &&
              !driveOnly &&
              (driveKey ? (
                <>
                  <p className="muted">
                    {t.workspaceUi.importDriveHint} {sourceId && t.workspaceUi.driveConvert}
                  </p>
                  <Action
                    pending={listing.isPending}
                    disabled={
                      !parsed.success ||
                      duplicate ||
                      drive.isPending ||
                      (Boolean(sourceId) &&
                        sources.find((s) => s.id === sourceId)?.url !== parsed.data)
                    }
                    onClick={() => parsed.success && listing.mutate(parsed.data)}
                  >
                    {t.workspaceUi.importDrive}
                  </Action>
                  {listing.isError && <p role="alert">{t.workspaceUi.driveImportFailed}</p>}
                  {listing.data === 0 && <p role="status">{t.workspaceUi.driveEmpty}</p>}
                </>
              ) : (
                <p className="muted">{t.workspaceUi.driveImportUnavailable}</p>
              ))}
            <p className="muted">
              {foldersOnly
                ? t.workspaceUi.driveSharingHint
                : delivery
                  ? t.workspaceUi.driveDeliveryHint
                  : t.workspaceUi.drivePreviewHint}
            </p>
            <Feedback error={drive.error} />
            <div className="row wrap">
              <Action
                type="submit"
                secondary={canImport}
                disabled={!parsed.success || duplicate || listing.isPending}
                pending={drive.isPending}
              >
                {foldersOnly ? t.workspaceUi.saveDriveLinkOnly : t.save}
              </Action>
              {sourceId && (
                <Action
                  secondary
                  disabled={listing.isPending}
                  pending={drive.isPending}
                  onClick={() => drive.mutate(null)}
                >
                  {t.delete}
                </Action>
              )}
            </div>
          </Form>
        </Modal>
      ) : null}
    </div>
  );
}
