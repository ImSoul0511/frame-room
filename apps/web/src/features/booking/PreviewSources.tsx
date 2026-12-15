import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { driveFolderId, galleryDriveUrlSchema } from '@frameroom/shared';
import { Action, Feedback, Field, FilePicker, Form, Modal } from '../../components/ui';
import { patch, post, upload } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';

type PreviewFile = { file: File; submissionId: string; path?: string };
type FailedPreview = { photo: PreviewFile; error: Error };

export function PreviewSources({
  bookingId,
  round,
  sources,
  onBusyChange,
}: {
  bookingId: string;
  round: number;
  sources: { id?: string; url: string; label?: string; selectedNames: string[] }[];
  onBusyChange?: (busy: boolean) => void;
}) {
  const t = useStrings();
  const client = useQueryClient();
  const [sourceId, setSourceId] = useState<string>();
  const [editingDrive, setEditingDrive] = useState(false);
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [completed, setCompleted] = useState(0);
  const [failures, setFailures] = useState<FailedPreview[]>([]);
  const refresh = () =>
    client.invalidateQueries({
      predicate: ({ queryKey }) => queryKey[2] === `/v1/bookings/${bookingId}/workspace`,
    });
  const drive = useTask(async (value: string | null) => {
    await patch(`/v1/bookings/${bookingId}/gallery-drive`, {
      url: value,
      add: !sourceId,
      sourceId,
      round,
      label,
    });
    await refresh();
    setEditingDrive(false);
  });
  const batch = useTask(async (photos: PreviewFile[]) => {
    const failed: FailedPreview[] = [];
    for (const [index, photo] of photos.entries()) {
      let path = photo.path;
      try {
        path ??= (await upload(photo.file, 'gallery-previews', bookingId)).storagePath;
        await post(
          `/v1/bookings/${bookingId}/gallery-images`,
          {
            storagePath: path,
            round,
            caption: photo.file.name.slice(0, 300),
          },
          photo.submissionId,
        );
      } catch (error) {
        failed.push({ photo: { ...photo, path }, error: error as Error });
      }
      setCompleted(index + 1);
    }
    setFailures(failed);
    await refresh();
  });
  const start = (photos: PreviewFile[]) => {
    setCompleted(0);
    setFailures([]);
    batch.mutate(photos);
  };
  const busy = batch.isPending || drive.isPending || failures.length > 0;
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);

  const parsed = galleryDriveUrlSchema.safeParse(url);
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
        <FilePicker
          label={t.workspaceUi.uploadPreviewSet}
          multiple
          disabled={busy}
          onFiles={(files) =>
            start(files.map((file) => ({ file, submissionId: crypto.randomUUID() })))
          }
        />
        <Action
          secondary
          disabled={batch.isPending}
          onClick={() => {
            drive.reset();
            setSourceId(undefined);
            setUrl('');
            setLabel('');
            setEditingDrive(true);
          }}
        >
          {t.workspaceUi.addDriveFolder}
        </Action>
      </div>
      {sources.map((source) => (
        <div key={source.id ?? source.url} className="preview-drive">
          <div className="row wrap">
            <a className="button-link" href={source.url} target="_blank" rel="noreferrer">
              {t.workspaceUi.openDriveFolder}
              {(source.label || sources.length > 1) &&
                ` · ${source.label || driveFolderId(source.url)}`}
            </a>
            {source.id && (
              <Action
                secondary
                disabled={busy}
                onClick={() => {
                  drive.reset();
                  setSourceId(source.id);
                  setUrl(source.url);
                  setLabel(source.label ?? '');
                  setEditingDrive(true);
                }}
              >
                {t.workspaceUi.changeDriveFolder}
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
        <ProgressBar
          label={t.workspaceUi.uploadingPreviewSet}
          value={completed}
          max={batch.variables.length}
          hasValueLabel
          formatValueLabel={(value, max) => `${value}/${max}`}
        />
      ) : null}
      {failures.length ? (
        <div>
          <Feedback error={failures[0].error} />
          <p>{failures.map(({ photo }) => photo.file.name).join(', ')}</p>
          <div className="row wrap">
            <Action secondary onClick={() => start(failures.map(({ photo }) => photo))}>
              {t.retry}
            </Action>
            <Action secondary onClick={() => setFailures([])}>
              {t.workspaceUi.skipFailedPhotos}
            </Action>
          </div>
        </div>
      ) : null}
      {editingDrive ? (
        <Modal
          title={sourceId ? t.workspaceUi.changeDriveFolder : t.workspaceUi.addDriveFolder}
          pending={drive.isPending}
          onClose={() => setEditingDrive(false)}
        >
          <Form
            onSubmit={() =>
              parsed.success && !duplicate && !drive.isPending && drive.mutate(parsed.data)
            }
          >
            <Field
              label={t.workspaceUi.driveFolderLink}
              value={url}
              onChange={setUrl}
              error={
                duplicate
                  ? t.workspaceUi.duplicateDriveFolder
                  : url && !parsed.success
                    ? t.workspaceUi.invalidDriveFolder
                    : undefined
              }
            />
            <Field
              label={t.workspaceUi.folderName}
              value={label}
              onChange={(value) => setLabel(value.slice(0, 120))}
            />
            <p className="muted">{t.workspaceUi.driveSharingHint}</p>
            <Feedback error={drive.error} />
            <div className="row wrap">
              <Action
                type="submit"
                disabled={!parsed.success || duplicate}
                pending={drive.isPending}
              >
                {t.save}
              </Action>
              {sourceId && (
                <Action secondary pending={drive.isPending} onClick={() => drive.mutate(null)}>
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
