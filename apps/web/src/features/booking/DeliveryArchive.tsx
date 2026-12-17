import { downloadZip } from 'client-zip';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../lib/auth';
import { Action } from '../../components/ui';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Workspace } from '../../lib/types';
import { useWorkspacePath } from './use-booking-workspace';

type Files = Workspace['deliveries'];

async function* originalFiles(files: Files, current: () => Files) {
  const used = new Set<string>();
  for (const file of files) {
    // Workspace polling renews the short-lived signed URLs during long downloads.
    const url = current().find((latest) => latest.id === file.id)?.url || file.url;
    const input = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!input.ok || !input.body) throw new Error('Download failed');
    const base = file.fileName.replace(/[\\/:*?"<>|]/g, '_').replace(/^\.+/, '') || 'photo';
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${n}-${base}`;
    used.add(name.toLowerCase());
    yield { input, name };
  }
}

export function DeliveryArchive({ files, bookingId }: { files: Files; bookingId: string }) {
  const t = useStrings();
  const client = useQueryClient();
  const { session } = useAuth();
  const workspacePath = useWorkspacePath(bookingId);
  const current = () =>
    client.getQueryData<Workspace>(['api', session?.user.id, workspacePath])?.deliveries ?? files;
  const photos = files.filter((file) => !file.driveUrl && !/\.zip$/i.test(file.fileName));
  const zip = useTask(async () => {
    const name = 'FrameRoom.zip';
    const picker = (
      window as Window & {
        showSaveFilePicker?: (options: { suggestedName: string }) => Promise<FileSystemFileHandle>;
      }
    ).showSaveFilePicker;
    if (picker) {
      try {
        const target = await picker.call(window, { suggestedName: name });
        const stream = await target.createWritable();
        await downloadZip(originalFiles(photos, current)).body!.pipeTo(stream);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        throw error;
      }
    } else {
      const blob = await downloadZip(originalFiles(photos, current)).blob();
      const link = document.createElement('a');
      link.download = name;
      link.href = URL.createObjectURL(blob);
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    }
  });
  if (!photos.length) return null;
  return (
    <>
      <Action
        pending={zip.isPending}
        disabled={photos.some((file) => !file.url)}
        onClick={() => zip.mutate()}
      >
        {`${t.workspaceUi.downloadZip} (${photos.length})`}
      </Action>
      {zip.isError && <p role="alert">{t.workspaceUi.zipError}</p>}
    </>
  );
}
