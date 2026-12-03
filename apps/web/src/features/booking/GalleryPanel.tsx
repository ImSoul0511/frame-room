import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Image, PhotoFeedback, Workspace } from '../../lib/types';
import { api, post } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { FittedImage } from '../../components/FittedImage';
import { Action, Area, Feedback, Form, Provenance } from '../../components/ui';
import { PhotoComparison } from './PhotoComparison';
import { PreviewSources } from './PreviewSources';
import './proofing-groups.css';

export function GalleryPanel({
  workspace: w,
  onUploadBusyChange,
}: {
  workspace: Workspace;
  onUploadBusyChange?: (busy: boolean) => void;
}) {
  const t = useStrings();
  const client = useQueryClient();
  const [selection, setSelection] = useState<string[]>(w.selections.map((s) => s.imageId));
  const [albumNote, setAlbumNote] = useState('');
  const [driveNames, setDriveNames] = useState('');
  const [page, setPage] = useState(1);
  const [grouped, setGrouped] = useState(true);
  const [comparisonKey, setComparisonKey] = useState<string>();
  const b = w.booking;
  const remove = useTask(async (id: string) => {
    await api(`/v1/bookings/${b.id}/gallery-images/${id}`, { method: 'DELETE' });
    await client.invalidateQueries({
      predicate: ({ queryKey }) => queryKey[2] === `/v1/bookings/${b.id}/workspace`,
    });
  });
  const retryGroups = useTask(async () => {
    await post(`/v1/bookings/${b.id}/gallery-groups/retry`);
    await client.invalidateQueries({
      predicate: ({ queryKey }) => queryKey[2] === `/v1/bookings/${b.id}/workspace`,
    });
  });
  const approve = useTask(async () => post(`/v1/bookings/${b.id}/selections/approve`));
  const reopen = useTask(async () => post(`/v1/bookings/${b.id}/selections/reopen`));
  const requestRevision = useTask(async () =>
    post(`/v1/bookings/${b.id}/selections/revision-request`),
  );
  const canSelect = w.isClient && w.gallery?.status === 'open_for_selection';
  const albumMode = w.proofing.mode === 'album';
  const round = w.gallery?.round ?? 1;
  const currentDrive = w.driveSources?.find((source) => source.round === round);
  const reviewing = Boolean(!albumMode && w.proofing.mode && round > 1);
  const allowPick = canSelect && !reviewing && !albumMode;
  const canUpload =
    w.isProvider &&
    (b.status === 'in_progress' ||
      (b.status === 'proofing' && round > 1 && w.gallery?.status === 'open_for_selection'));
  const visibleImages = w.images.filter((image) => !image.proofRound || image.proofRound <= round);
  const hasRoundImages = visibleImages.some((image) => (image.proofRound ?? 1) === round);
  const namedPhotos =
    allowPick && currentDrive
      ? driveNames
          .split('\n')
          .map((name) => name.trim())
          .filter(Boolean)
      : [];
  const selectedCount = selection.length + namedPhotos.length;
  const choose = useTask(async () =>
    post(`/v1/bookings/${b.id}/selections`, {
      imageIds: reviewing ? [] : selection,
      albumNote,
      ...(namedPhotos.length ? { drivePhotoNames: namedPhotos } : {}),
    }),
  );
  const groups = new Map<string, Image[]>();
  for (const photo of visibleImages) {
    if (!photo.similarityGroupKey) continue;
    const group = groups.get(photo.similarityGroupKey) ?? [];
    group.push(photo);
    groups.set(photo.similarityGroupKey, group);
  }
  const similarGroups = [...groups.entries()].filter(([, photos]) => photos.length > 1);
  const showGroups = grouped && !canUpload && similarGroups.length > 0;
  const flatPhotos = showGroups
    ? visibleImages.filter(
        (photo) => !photo.similarityGroupKey || groups.get(photo.similarityGroupKey)!.length < 2,
      )
    : visibleImages;
  const compared = comparisonKey ? groups.get(comparisonKey) : undefined;
  const canPick = (id: string) =>
    !canSelect || albumMode || selectedCount < w.proofing.quota || selection.includes(id);
  const changeSelection = (id: string, checked: boolean) =>
    setSelection((previous) =>
      checked
        ? previous.includes(id) ||
          (canSelect && !albumMode && previous.length + namedPhotos.length >= w.proofing.quota)
          ? previous
          : [...previous, id]
        : previous.filter((value) => value !== id),
    );
  const validNames =
    new Set(namedPhotos).size === namedPhotos.length &&
    namedPhotos.every((name) => name.length <= 255);
  const canSubmit =
    validNames &&
    (albumMode
      ? round === 1 || hasRoundImages || Boolean(currentDrive)
      : reviewing
        ? hasRoundImages || Boolean(currentDrive)
        : w.proofing.mode
          ? selectedCount === w.proofing.quota
          : selectedCount > 0 && selectedCount <= w.proofing.quota);
  return (
    <>
      <div className="section-header booking-gallery-heading">
        <h2>{t.booking.gallery}</h2>
        {w.gallery ? (
          <span className="booking-gallery-round">
            {t.booking.round} {w.gallery.round}
          </span>
        ) : null}
      </div>
      {canUpload ? (
        <PreviewSources
          bookingId={b.id}
          driveUrl={currentDrive?.url}
          onBusyChange={onUploadBusyChange}
        />
      ) : null}
      {w.driveSources?.map((source) => (
        <div className="preview-drive" key={source.round}>
          <a className="button-link" href={source.url} target="_blank" rel="noreferrer">
            {t.workspaceUi.openDriveFolder}
            {source.round !== round ? ` · ${t.booking.round} ${source.round}` : ''}
          </a>
          {source.selectedNames.length ? (
            <p>
              {t.workspaceUi.driveSelectedPhotos} {source.selectedNames.join(', ')}
            </p>
          ) : null}
        </div>
      ))}
      <Feedback
        error={
          remove.error ??
          retryGroups.error ??
          choose.error ??
          reopen.error ??
          requestRevision.error ??
          approve.error
        }
      />
      {w.gallery?.groupingStatus === 'pending' || w.gallery?.groupingStatus === 'running' ? (
        <p className="muted" role="status">
          {t.workspaceUi.groupingPending}
        </p>
      ) : null}
      {w.gallery?.groupingStatus === 'failed' ? (
        <div className="row wrap" role="status">
          <p>{t.workspaceUi.groupingFailed}</p>
          {w.isProvider ? (
            <Action secondary pending={retryGroups.isPending} onClick={() => retryGroups.mutate()}>
              {t.workspaceUi.retryGrouping}
            </Action>
          ) : null}
        </div>
      ) : null}
      {!canUpload && similarGroups.length ? (
        <div className="row wrap">
          <Action
            secondary={grouped === false}
            onClick={() => {
              setGrouped(true);
              setPage(1);
            }}
          >
            {t.workspaceUi.photoGroups}
          </Action>
          <Action
            secondary={grouped}
            onClick={() => {
              setGrouped(false);
              setPage(1);
            }}
          >
            {t.workspaceUi.allPhotos}
          </Action>
        </div>
      ) : null}
      {canSelect && !albumMode && !reviewing ? (
        <p>
          {t.workspaceUi.selectionHint} {selectedCount}/{w.proofing.quota}
        </p>
      ) : null}
      {allowPick && currentDrive ? (
        <Area
          label={t.workspaceUi.driveSelectedPhotos}
          value={driveNames}
          onChange={setDriveNames}
          placeholder={t.workspaceUi.drivePhotoNamesHint}
          error={validNames ? undefined : t.workspaceUi.invalidDrivePhotoNames}
        />
      ) : null}
      {showGroups ? (
        <>
          <div className="proofing-gallery-grid">
            {similarGroups.slice(0, page * 48).map(([key, photos]) => {
              const cover = photos.find((photo) => photo.id === key) ?? photos[0];
              return (
                <figure key={key}>
                  <FittedImage
                    src={cover.thumbnailUrl ?? cover.url}
                    alt={cover.caption || t.booking.gallery}
                    loading="lazy"
                  />
                  <div className="proofing-group-action">
                    <Action secondary onClick={() => setComparisonKey(key)}>
                      {`${t.workspaceUi.comparePhotos} · ${photos.length} ${t.workspaceUi.photosInGroup}`}
                    </Action>
                  </div>
                </figure>
              );
            })}
          </div>
          {flatPhotos.length ? <h3>{t.workspaceUi.ungroupedPhotos}</h3> : null}
        </>
      ) : null}
      {compared && compared.length > 1 ? (
        <PhotoComparison
          key={comparisonKey}
          photos={compared}
          selected={selection}
          canPick={canPick}
          onPick={allowPick ? changeSelection : undefined}
          onClose={() => setComparisonKey(undefined)}
        />
      ) : null}
      <div className="proofing-gallery-grid">
        {flatPhotos.slice(0, page * 48).map((i) => (
          <figure key={i.id} data-selected={selection.includes(i.id) || undefined}>
            <ProofingPhoto
              image={i}
              notes={w.photoFeedback.filter((item) => item.imageId === i.id)}
              editable={
                canSelect &&
                (albumMode || selection.includes(i.id) || (reviewing && i.proofRound === round))
              }
              bookingId={b.id}
              round={w.gallery?.round ?? 1}
            />
            {allowPick ? (
              <label className="image-check">
                <input
                  type="checkbox"
                  aria-label={`${t.booking.selected}: ${i.caption || i.id}`}
                  checked={selection.includes(i.id)}
                  disabled={!canPick(i.id)}
                  onChange={(event) => changeSelection(i.id, event.target.checked)}
                />
              </label>
            ) : null}
            {canUpload &&
            (i.proofRound ?? 1) === round &&
            !w.photoFeedback.some((note) => note.imageId === i.id) ? (
              <button
                type="button"
                className="proofing-delete-action"
                aria-label={
                  i.caption
                    ? `${t.workspaceUi.deletePhoto}: ${i.caption}`
                    : t.workspaceUi.deletePhoto
                }
                title={t.workspaceUi.deletePhoto}
                disabled={remove.isPending && remove.variables === i.id}
                onClick={() => remove.mutate(i.id)}
              >
                <svg
                  aria-hidden="true"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5" />
                </svg>
              </button>
            ) : null}
            {i.provenance !== 'captured' ? (
              <figcaption>
                <Provenance value={i.provenance} />
              </figcaption>
            ) : null}
          </figure>
        ))}
      </div>
      {(flatPhotos.length > page * 48 || (showGroups && similarGroups.length > page * 48)) && (
        <Action secondary onClick={() => setPage(page + 1)}>
          {t.design.loadMore}
        </Action>
      )}
      {w.roundNotes?.map((note) => (
        <p key={note.round}>
          {t.booking.round} {note.round} · {note.note}
        </p>
      ))}
      {canSelect && (albumMode || (reviewing && currentDrive)) && (
        <>
          <Area label={t.workspaceUi.albumFeedback} value={albumNote} onChange={setAlbumNote} />
        </>
      )}
      {canSelect ? (
        <Action pending={choose.isPending} disabled={!canSubmit} onClick={() => choose.mutate()}>
          {t.booking.selection}
        </Action>
      ) : null}
      {w.isClient &&
      w.gallery?.status === 'selection_submitted' &&
      !w.gallery.revisionRequestedAt &&
      w.gallery.approvedRound !== round &&
      (w.proofing.mode !== 'print' || round >= 2) ? (
        <Action pending={approve.isPending} onClick={() => approve.mutate()}>
          {t.workspaceUi.approveProof}
        </Action>
      ) : null}
      {w.isClient &&
      w.gallery?.status === 'selection_submitted' &&
      w.gallery.round <= Math.max(w.proofing.mode === 'print' ? 1 : 0, w.proofing.revisions) &&
      !w.gallery.revisionRequestedAt ? (
        <Action
          secondary
          pending={requestRevision.isPending}
          onClick={() => requestRevision.mutate()}
        >
          {t.booking.requestRevision}
        </Action>
      ) : null}
      {w.gallery?.revisionRequestedAt ? <p>{t.booking.waiting}</p> : null}
      {w.isProvider &&
      w.gallery?.status === 'selection_submitted' &&
      w.gallery.revisionRequestedAt ? (
        <Action secondary pending={reopen.isPending} onClick={() => reopen.mutate()}>
          {t.booking.reopen}
        </Action>
      ) : null}
    </>
  );
}

function ProofingPhoto({
  image,
  notes,
  editable,
  bookingId,
  round,
}: {
  image: Image;
  notes: PhotoFeedback[];
  editable: boolean;
  bookingId: string;
  round: number;
}) {
  const t = useStrings();
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [pinMode, setPinMode] = useState(false);
  const [note, setNote] = useState('');
  const save = useTask(async () => {
    await post(`/v1/bookings/${bookingId}/photo-feedback`, {
      imageId: image.id,
      round,
      note,
      ...position,
    });
    setNote('');
    setPosition(null);
    setPinMode(false);
  });
  const photo = (
    <FittedImage loading="lazy" src={image.url} alt={image.caption || t.booking.gallery} />
  );
  const pins = notes.filter((item) => item.x !== null && item.y !== null);
  return (
    <>
      <div className="proofing-frame">
        {pinMode && editable ? (
          <button
            type="button"
            className="proofing-photo-button"
            aria-label={t.workspaceUi.pin}
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              const point =
                event.detail === 0
                  ? { x: 0.5, y: 0.5 }
                  : {
                      x: (event.clientX - bounds.left) / bounds.width,
                      y: (event.clientY - bounds.top) / bounds.height,
                    };
              setPosition(point);
            }}
          >
            {photo}
          </button>
        ) : (
          photo
        )}
        {pins.map((item, i) => (
          <span
            key={item.id}
            className="proofing-pin"
            style={{ left: `${item.x! * 100}%`, top: `${item.y! * 100}%` }}
            aria-hidden="true"
          >
            {i + 1}
          </span>
        ))}
        {position ? (
          <span
            className="proofing-pin"
            style={{ left: `${position.x * 100}%`, top: `${position.y * 100}%` }}
            aria-hidden="true"
          >
            +
          </span>
        ) : null}
      </div>
      {notes.length ? (
        <ul>
          {notes.map((item) => (
            <li key={item.id}>
              {t.booking.round} {item.round} ·{' '}
              {item.x === null ? '' : `${pins.indexOf(item) + 1}. `}
              {item.note}
            </li>
          ))}
        </ul>
      ) : null}
      {editable ? (
        <Form onSubmit={() => save.mutate()}>
          <Action
            secondary
            onClick={() => {
              setPinMode(!pinMode);
              setPosition(null);
            }}
          >
            {pinMode ? t.workspaceUi.feedback : t.workspaceUi.pin}
          </Action>
          {pinMode && !position ? <p role="status">{t.workspaceUi.pinHint}</p> : null}
          <Area
            label={pinMode ? t.workspaceUi.pinNote : t.workspaceUi.feedback}
            value={note}
            onChange={setNote}
          />
          <Action
            secondary
            type="submit"
            pending={save.isPending}
            disabled={!note.trim() || (pinMode && !position)}
          >
            {t.save}
          </Action>
          <Feedback error={save.error} />
        </Form>
      ) : null}
    </>
  );
}
