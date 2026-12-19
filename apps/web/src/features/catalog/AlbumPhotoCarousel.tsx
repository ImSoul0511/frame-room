import { useEffect, useRef, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { Action, Feedback, Modal, QueryState } from '../../components/ui';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useStrings } from '../../lib/i18n';
import type { Workspace } from '../../lib/types';
import type { ApprovedPhoto } from '../booking/ApprovedPhotoPicker';
import type { usePortfolioSelection } from './PortfolioUpload';
import { isPhotoCaptionTooLong } from './photo-metadata';
import { PhotoFields, CopyPhotoInfo, type PhotoInfo } from './PhotoFields';
import './album-photo-carousel.css';

export function AlbumPhotoCarousel({
  selection,
  approvedPhotos,
  onApprovedChange,
  studioId,
  pending,
  allowCover = false,
}: {
  allowCover?: boolean;
  selection: ReturnType<typeof usePortfolioSelection>;
  approvedPhotos: ApprovedPhoto[];
  onApprovedChange: (photos: ApprovedPhoto[]) => void;
  studioId?: string;
  pending: boolean;
}) {
  const t = useStrings();
  const { session } = useAuth();
  const [activeId, setActiveId] = useState('');
  const [editingId, setEditingId] = useState<string>();
  const strip = useRef<HTMLDivElement>(null);
  const bookings = [...new Set(approvedPhotos.map((photo) => photo.bookingId))];
  const queries = useQueries({
    queries: bookings.map((id) => {
      const path = '/v1/bookings/' + id + '/workspace' + (studioId ? '?studioId=' + studioId : '');
      return {
        queryKey: ['api', session?.user.id ?? 'public', path],
        queryFn: ({ signal }: { signal: AbortSignal }) => api<Workspace>(path, { signal }),
        retry: false,
      };
    }),
  });
  const items = [
    ...selection.drafts.map((draft) => ({
      id: draft.id,
      src: draft.preview,
      approved: false,
      attention: Boolean(draft.error) || isPhotoCaptionTooLong(draft.caption),
    })),
    ...approvedPhotos.map((photo) => ({
      id: photo.deliveryId,
      src: queries[bookings.indexOf(photo.bookingId)]?.data?.deliveries.find(
        (file) => file.id === photo.deliveryId,
      )?.url,
      approved: true,
      attention: Boolean(photo.info && isPhotoCaptionTooLong(photo.info.caption)),
    })),
  ];
  const requestedId = selection.selected?.id ?? activeId;
  const found = items.findIndex((item) => item.id === requestedId);
  const index = found < 0 ? 0 : found;
  const active = items[index];
  useEffect(() => {
    const container = strip.current;
    const thumb = container?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (container && thumb)
      container.scrollTo({
        left: thumb.offsetLeft - (container.clientWidth - thumb.clientWidth) / 2,
        behavior: 'smooth',
      });
  }, [active?.id]);
  function choose(next: number) {
    const item = items[next];
    if (!item) return;
    setEditingId(undefined);
    setActiveId(item.id);
    selection.setSelectedId(item.approved ? undefined : item.id);
  }
  function remove() {
    if (!active || pending) return;
    const next = items[index + 1] ?? items[index - 1];
    setActiveId(next?.id ?? '');
    if (active.approved)
      onApprovedChange(approvedPhotos.filter((photo) => photo.deliveryId !== active.id));
    else {
      const draft = selection.drafts.find((draft) => draft.id === active.id);
      if (draft) selection.remove(draft);
    }
    selection.setSelectedId(next && !next.approved ? next.id : undefined);
  }
  const editingDraft = selection.drafts.find((photo) => photo.id === editingId);
  const editingApproved = approvedPhotos.find((photo) => photo.deliveryId === editingId);
  const info: PhotoInfo | undefined =
    editingDraft ??
    (editingApproved
      ? (editingApproved.info ?? { caption: '', provenance: 'captured', tagIds: [] })
      : undefined);
  function updateInfo(changes: Partial<PhotoInfo>) {
    if (editingDraft) selection.edit(editingDraft.id, changes);
    else if (editingApproved && info)
      onApprovedChange(
        approvedPhotos.map((photo) =>
          photo.deliveryId === editingApproved.deliveryId
            ? { ...photo, info: { ...info, ...changes } }
            : photo,
        ),
      );
  }
  if (!active) return null;
  const currentPhoto = t.profileUi.photo + ' ' + (index + 1);
  const remote = active.approved
    ? queries[
        bookings.indexOf(approvedPhotos.find((photo) => photo.deliveryId === active.id)!.bookingId)
      ]
    : undefined;
  return (
    <section
      className="album-photo-carousel"
      aria-label={t.profileUi.photos}
      onKeyDown={(event) => {
        if (editingId) return;
        if (event.key === 'ArrowLeft' && index > 0) {
          event.preventDefault();
          choose(index - 1);
        }
        if (event.key === 'ArrowRight' && index < items.length - 1) {
          event.preventDefault();
          choose(index + 1);
        }
      }}
    >
      <div className="album-photo-stage">
        {active.src ? (
          <div className="album-photo-frame">
            <button
              type="button"
              className="album-photo-edit"
              disabled={pending}
              aria-label={t.portfolio.editSelection + ': ' + currentPhoto}
              onClick={() => {
                setEditingId(active.id);
                selection.setSelectedId(active.approved ? undefined : active.id);
              }}
            >
              <img key={active.id} src={active.src} alt={currentPhoto} />
            </button>
            <button
              type="button"
              className="album-photo-remove"
              disabled={pending}
              aria-label={t.site.removeFile + ': ' + currentPhoto}
              onClick={remove}
            >
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        ) : remote ? (
          <QueryState query={remote} />
        ) : null}
      </div>
      <div className="album-photo-navigation">
        <button
          type="button"
          className="album-photo-arrow"
          aria-label={t.profileUi.previous}
          disabled={index === 0}
          onClick={() => choose(index - 1)}
        >
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="m15 5-7 7 7 7" />
          </svg>
        </button>
        <div className="album-photo-strip" ref={strip}>
          <div className="album-photo-thumbs">
            {items.map((item, position) => (
              <button
                type="button"
                key={item.id}
                aria-pressed={item.id === active.id}
                aria-label={
                  t.profileUi.photo +
                  ' ' +
                  (position + 1) +
                  (item.attention ? ': ' + t.portfolio.photoNeedsAttention : '')
                }
                onClick={() => choose(position)}
              >
                {item.src && <img src={item.src} alt="" loading="lazy" />}
                <span>
                  {position + 1}
                  {item.attention ? ' !' : ''}
                </span>
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className="album-photo-arrow"
          aria-label={t.profileUi.next}
          disabled={index === items.length - 1}
          onClick={() => choose(index + 1)}
        >
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="m9 5 7 7-7 7" />
          </svg>
        </button>
      </div>
      <small className="album-photo-counter" aria-live="polite">
        {index + 1} / {items.length}
      </small>
      {editingId && info && !pending && (
        <Modal
          title={t.profileUi.photo + ' ' + (items.findIndex((item) => item.id === editingId) + 1)}
          onClose={() => setEditingId(undefined)}
        >
          <div className="album-photo-editor">
            <PhotoFields value={info} error={editingDraft?.error} onChange={updateInfo} />
            <Feedback error={editingDraft?.error} />
            {editingDraft && (
              <div className="row wrap">
                <CopyPhotoInfo
                  photos={selection.drafts}
                  source={editingDraft}
                  onCopy={selection.copyInfo}
                />
                {allowCover && selection.drafts[0]?.id !== editingDraft.id && (
                  <Action secondary onClick={() => selection.cover(editingDraft.id)}>
                    {t.site.useCover}
                  </Action>
                )}
              </div>
            )}
            <div className="modal-confirm-actions">
              <Action
                disabled={isPhotoCaptionTooLong(info.caption)}
                onClick={() => setEditingId(undefined)}
              >
                {t.save}
              </Action>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
