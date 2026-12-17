import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Action, Feedback, Modal } from '../../components/ui';
import { patch, RequestError } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useWorkspacePath } from './use-booking-workspace';
import type { Image, Workspace } from '../../lib/types';

export function previewGroups(photos: Image[]) {
  const groups = new Map<string, Image[]>();
  for (const photo of photos) {
    const key = photo.similarityGroupKey;
    if (!key) continue;
    const group = groups.get(key) ?? [];
    group.push(photo);
    groups.set(key, group);
  }
  for (const [key, group] of groups) if (group.length < 2) groups.delete(key);
  return groups;
}

export function PreviewThumbnail({ photo, decorative }: { photo: Image; decorative?: boolean }) {
  const t = useStrings();
  const [failed, setFailed] = useState<string>();
  const src =
    photo.thumbnailUrl && photo.thumbnailUrl !== failed && photo.url !== failed
      ? photo.thumbnailUrl
      : photo.url;
  return !src || src === failed ? (
    <span>{t.discovery.noImage}</span>
  ) : (
    <img
      src={src}
      alt={decorative ? '' : photo.caption || t.booking.gallery}
      loading="lazy"
      onError={() => setFailed(src)}
    />
  );
}

type GroupChange = 'group' | 'separate' | 'automatic';
type GroupResult = Pick<Image, 'id' | 'similarityGroupKey'>;

export function PhotoGroups({
  bookingId,
  round,
  photos,
}: {
  bookingId: string;
  round: number;
  photos: Image[];
}) {
  const t = useStrings();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  return (
    <>
      <div className="row wrap">
        <Action
          secondary
          onClick={() => {
            setOpen(true);
            setNotice('');
          }}
        >
          {t.site.organizePhotos}
        </Action>
        {notice && <small role="status">{notice}</small>}
      </div>
      {open && (
        <GroupEditor
          bookingId={bookingId}
          round={round}
          photos={photos}
          close={(message = '') => {
            setOpen(false);
            setNotice(message);
          }}
        />
      )}
    </>
  );
}

function GroupEditor({
  bookingId,
  round,
  photos,
  close,
}: {
  bookingId: string;
  round: number;
  photos: Image[];
  close: (message?: string) => void;
}) {
  const client = useQueryClient();
  const { session } = useAuth();
  const t = useStrings();
  const [selected, setSelected] = useState(new Map<string, string | null>());
  const groups = previewGroups(photos);
  const labels = new Map([...groups.keys()].map((key, index) => [key, index + 1]));
  const workspace = ['api', session?.user.id, useWorkspacePath(bookingId)];
  const save = useTask(
    async (action: GroupChange) => {
      const images = Array.from(selected, ([id, key]) => ({ id, key }));
      const result = await patch<GroupResult[]>('/v1/bookings/' + bookingId + '/gallery-groups', {
        round,
        action,
        images,
      });
      const updated = new Map(result.map((image) => [image.id, image.similarityGroupKey]));
      await client.cancelQueries({ queryKey: workspace, exact: true });
      client.setQueryData<Workspace>(workspace, (current) => {
        if (!current?.gallery || current.gallery.round !== round) return current;
        const pending = action === 'automatic';
        return {
          ...current,
          gallery: pending
            ? { ...current.gallery, groupingStatus: 'pending' as const }
            : current.gallery,
          images: current.images.map((image) => {
            if (updated.has(image.id))
              return { ...image, similarityGroupKey: updated.get(image.id) };
            if (
              pending &&
              (image.proofRound ?? 1) === round &&
              !image.similarityGroupKey?.startsWith('manual:')
            )
              return { ...image, similarityGroupKey: null };
            return image;
          }),
        };
      });
      close(action === 'automatic' ? t.workspaceUi.groupingPending : t.site.groupsSaved);
    },
    {
      onError: (error) => {
        if (error instanceof RequestError && error.status === 409) {
          setSelected(new Map());
          void client.invalidateQueries({ queryKey: workspace, exact: true });
        }
      },
    },
  );
  const keys = [...selected.values()];
  const canReset = keys.some((key) => key?.startsWith('manual:'));
  const canSeparate = keys.some((key) => !key?.startsWith('manual:solo:'));
  return (
    <Modal title={t.site.organizePhotos} onClose={() => close()} closeDisabled={save.isPending}>
      <div className="photo-group-editor">
        <p className="muted">{t.site.groupHelp}</p>
        <div className="group-thumbnails">
          {photos.map((photo, index) => {
            const key = photo.similarityGroupKey ?? null;
            const number = key && labels.get(key);
            const checked = selected.has(photo.id);
            return (
              <button
                type="button"
                className="group-thumbnail"
                key={photo.id}
                aria-pressed={checked}
                disabled={save.isPending || (!checked && selected.size >= 500)}
                onClick={() => {
                  save.reset();
                  setSelected((previous) => {
                    const next = new Map(previous);
                    if (next.has(photo.id)) next.delete(photo.id);
                    else next.set(photo.id, key);
                    return next;
                  });
                }}
              >
                <PreviewThumbnail photo={photo} />
                <span className="group-thumbnail-name">
                  {index + 1}. {photo.caption || t.booking.gallery}
                </span>
                <small>
                  {number ? t.site.photoGroup + ' ' + number : t.site.singlePhoto}
                  {key?.startsWith('manual:') ? ' · ' + t.site.manualGroup : ''}
                </small>
                {checked && (
                  <span className="group-thumbnail-check" aria-hidden="true">
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="group-editor-actions">
          <div className="row between">
            <strong role="status">
              {t.site.groupChosen} {selected.size}/{Math.min(500, photos.length)}
            </strong>
            <button
              className="text-button"
              type="button"
              disabled={save.isPending || !selected.size}
              onClick={() => {
                setSelected(new Map());
                save.reset();
              }}
            >
              {t.site.clearGroupSelection}
            </button>
          </div>
          <Feedback error={save.error} />
          <div className="row wrap">
            <Action
              disabled={save.isPending || selected.size < 2}
              pending={save.isPending && save.variables === 'group'}
              onClick={() => save.mutate('group')}
            >
              {t.site.mergeGroup}
            </Action>
            <Action
              secondary
              disabled={save.isPending || !canSeparate}
              pending={save.isPending && save.variables === 'separate'}
              onClick={() => save.mutate('separate')}
            >
              {t.site.splitGroup}
            </Action>
            {canReset && (
              <Action
                secondary
                disabled={save.isPending}
                pending={save.isPending && save.variables === 'automatic'}
                onClick={() => save.mutate('automatic')}
              >
                {t.site.resetGroup}
              </Action>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
