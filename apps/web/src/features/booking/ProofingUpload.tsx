import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Action, FilePicker } from '../../components/ui';
import { post, upload } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';

type Upload = {
  id: string;
  file: File;
  status: 'pending' | 'uploading' | 'ready' | 'failed';
  storagePath?: string;
  error?: string;
};

export function ProofingUpload({
  bookingId,
  onBusyChange,
}: {
  bookingId: string;
  onBusyChange?: (busy: boolean) => void;
}) {
  const t = useStrings();
  const client = useQueryClient();
  const [entries, setEntries] = useState<Upload[]>([]);
  const update = (id: string, changes: Partial<Upload>) =>
    setEntries((old) => old.map((entry) => (entry.id === id ? { ...entry, ...changes } : entry)));
  async function transfer(files: Upload[]) {
    for (const entry of files) {
      update(entry.id, { status: 'uploading', error: undefined });
      try {
        const storagePath =
          entry.storagePath ??
          (await upload(entry.file, 'gallery-previews', bookingId)).storagePath;
        update(entry.id, { storagePath });
        await post(`/v1/bookings/${bookingId}/gallery-images`, {
          storagePath,
          caption: entry.file.name,
        });
        update(entry.id, { status: 'ready' });
      } catch (error) {
        update(entry.id, {
          status: 'failed',
          error: error instanceof Error ? error.message : t.messaging.imageUploadFailed,
        });
      }
    }
    await client.invalidateQueries({
      predicate: ({ queryKey }) => queryKey[2] === `/v1/bookings/${bookingId}/workspace`,
    });
  }
  const batch = useTask(async (files: Upload[]) => {
    onBusyChange?.(true);
    try {
      await transfer(files);
    } finally {
      onBusyChange?.(false);
    }
  });
  const failed = entries.filter((item) => item.status === 'failed');
  return (
    <div className="proofing-upload">
      <FilePicker
        label={t.booking.addImages}
        multiple
        disabled={batch.isPending}
        onFiles={(files) => {
          const selected = files.map((file) => ({
            id: crypto.randomUUID(),
            file,
            status: 'pending' as const,
          }));
          setEntries((old) => [...old.filter((entry) => entry.status === 'failed'), ...selected]);
          batch.mutate(selected);
        }}
      />
      {entries.length ? (
        <div role="status" aria-live="polite">
          <p>
            {t.workspaceUi.readyUploads} {entries.filter((item) => item.status === 'ready').length}/
            {entries.length}
          </p>
          <ul className="proofing-upload-progress">
            {entries
              .filter((item) => item.status !== 'ready')
              .map((entry) => (
                <li key={entry.id}>
                  {entry.file.name} ·{' '}
                  {entry.error ??
                    (entry.status === 'uploading'
                      ? t.messaging.imageUploading
                      : t.workspaceUi.pending)}
                </li>
              ))}
          </ul>
        </div>
      ) : null}
      {failed.length && !batch.isPending ? (
        <Action secondary onClick={() => batch.mutate(failed)}>
          {t.workspaceUi.retryUploads}
        </Action>
      ) : null}
    </div>
  );
}
