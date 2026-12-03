import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { galleryDriveUrlSchema } from '@frameroom/shared';
import { Action, Feedback, Field, FilePicker, Form, Modal } from '../../components/ui';
import { patch, post, upload } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';

type PreviewFile = { file: File; submissionId: string; path?: string };
type FailedPreview = { photo: PreviewFile; error: Error };

export function PreviewSources({
  bookingId,
  driveUrl,
  onBusyChange,
}: {
  bookingId: string;
  driveUrl?: string;
  onBusyChange?: (busy: boolean) => void;
}) {
  const t = useStrings();
  const client = useQueryClient();
  const [editingDrive, setEditingDrive] = useState(false);
  const [url, setUrl] = useState('');
  const [completed, setCompleted] = useState(0);
  const [failures, setFailures] = useState<FailedPreview[]>([]);
  const refresh = () =>
    client.invalidateQueries({
      predicate: ({ queryKey }) => queryKey[2] === `/v1/bookings/${bookingId}/workspace`,
    });
  const drive = useTask(async (value: string | null) => {
    await patch(`/v1/bookings/${bookingId}/gallery-drive`, { url: value });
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
            setUrl(driveUrl ?? '');
            setEditingDrive(true);
          }}
        >
          {driveUrl ? t.workspaceUi.changeDriveFolder : t.workspaceUi.addDriveFolder}
        </Action>
      </div>
      {batch.isPending ? (
        <p role="status">
          {t.workspaceUi.uploadingPreviewSet} {completed}/{batch.variables?.length}
        </p>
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
          title={t.workspaceUi.addDriveFolder}
          pending={drive.isPending}
          onClose={() => setEditingDrive(false)}
        >
          <Form onSubmit={() => parsed.success && !drive.isPending && drive.mutate(parsed.data)}>
            <Field
              label={t.workspaceUi.driveFolderLink}
              value={url}
              onChange={setUrl}
              error={url && !parsed.success ? t.workspaceUi.invalidDriveFolder : undefined}
            />
            <p className="muted">{t.workspaceUi.driveSharingHint}</p>
            <Feedback error={drive.error} />
            <div className="row wrap">
              <Action type="submit" disabled={!parsed.success} pending={drive.isPending}>
                {t.save}
              </Action>
              {driveUrl ? (
                <Action secondary disabled={drive.isPending} onClick={() => drive.mutate(null)}>
                  {t.delete}
                </Action>
              ) : null}
            </div>
          </Form>
        </Modal>
      ) : null}
    </div>
  );
}
