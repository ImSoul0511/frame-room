import { driveFolderId } from '@frameroom/shared';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Image, PhotoFeedback, Workspace } from '../../lib/types';
import { api, post } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { FittedImage } from '../../components/FittedImage';
import { LoadingState } from '../../components/LoadingState';
import { Action, Area, Feedback, Provenance } from '../../components/ui';
import { PhotoComparison } from './PhotoComparison';
import { PreviewSources } from './PreviewSources';
import './proofing-groups.css';

type DraftPin = { x: number; y: number; note: string };
type PhotoDraft = { general: string; pins: DraftPin[] };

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
  const [driveNames, setDriveNames] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [step, setStep] = useState<'select' | 'annotate'>('select');
  const [annotationIndex, setAnnotationIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, PhotoDraft>>({});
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
  const currentSources = (w.driveSources ?? []).filter((source) => source.round === round);
  const currentDrive = currentSources[0];
  const reviewing = Boolean(!albumMode && w.proofing.mode && round > 1);
  const allowPick = canSelect && !reviewing && !albumMode;
  const canUpload =
    w.isProvider &&
    (b.status === 'in_progress' ||
      (b.status === 'proofing' && round > 1 && w.gallery?.status === 'open_for_selection'));
  const visibleImages = w.images.filter((image) => !image.proofRound || image.proofRound <= round);
  const hasRoundImages = visibleImages.some((image) => (image.proofRound ?? 1) === round);
  const pickedSources = allowPick
    ? currentSources
        .map((source) => ({
          sourceId: source.id,
          names: (driveNames[source.id ?? source.url] ?? '')
            .split('\n')
            .map((name) => name.trim())
            .filter(Boolean),
        }))
        .filter((source) => source.names.length)
    : [];
  const namedPhotos = pickedSources.flatMap((source) => source.names);
  const selectedNames = [
    ...namedPhotos,
    ...visibleImages
      .filter((image) => selection.includes(image.id))
      .map((image) => image.caption ?? ''),
  ]
    .filter(Boolean)
    .map((name) => name.normalize('NFC').trim().toLowerCase());
  const possibleDuplicate = new Set(selectedNames).size !== selectedNames.length;
  const selectedCount = selection.length + namedPhotos.length;
  const activeDrafts = Object.entries(drafts).filter(
    ([imageId]) => !allowPick || selection.includes(imageId),
  );
  const feedback = activeDrafts.flatMap(([imageId, draft]) => [
    ...(draft.general.trim() ? [{ imageId, note: draft.general.trim(), x: null, y: null }] : []),
    ...draft.pins
      .filter((pin) => pin.note.trim())
      .map((pin) => ({ imageId, note: pin.note.trim(), x: pin.x, y: pin.y })),
  ]);
  const validFeedback = activeDrafts.every(
    ([, draft]) =>
      draft.general.length <= 1000 &&
      draft.pins.every((pin) => pin.note.trim().length > 0 && pin.note.length <= 1000),
  );
  const choose = useTask(async () => {
    await post(`/v1/bookings/${b.id}/selections`, {
      imageIds: reviewing ? [] : selection,
      albumNote,
      ...(namedPhotos.length
        ? pickedSources.every((source) => source.sourceId)
          ? { driveSelections: pickedSources }
          : { drivePhotoNames: namedPhotos }
        : {}),
      feedback,
    });
    await client.invalidateQueries({
      predicate: ({ queryKey }) => queryKey[2] === `/v1/bookings/${b.id}/workspace`,
    });
  });
  const groups = new Map<string, Image[]>();
  for (const photo of visibleImages) {
    if (!photo.similarityGroupKey) continue;
    const group = groups.get(photo.similarityGroupKey) ?? [];
    group.push(photo);
    groups.set(photo.similarityGroupKey, group);
  }
  const annotationStep = canSelect && (!allowPick || step === 'annotate');
  const annotationPhotos = allowPick
    ? visibleImages.filter((photo) => selection.includes(photo.id))
    : reviewing
      ? visibleImages.filter((photo) => (photo.proofRound ?? 1) === round)
      : visibleImages;
  const currentAnnotationIndex = Math.min(
    annotationIndex,
    Math.max(0, annotationPhotos.length - 1),
  );
  const displayedPhotos = annotationStep
    ? annotationPhotos.slice(currentAnnotationIndex, currentAnnotationIndex + 1)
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
    pickedSources.every((source) => new Set(source.names).size === source.names.length) &&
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
          round={round}
          sources={currentSources}
          onBusyChange={onUploadBusyChange}
        />
      ) : null}
      {w.driveSources
        ?.filter((source) => !canUpload || source.round !== round)
        .map((source) => (
          <div className="preview-drive" key={source.id ?? source.url}>
            <a className="button-link" href={source.url} target="_blank" rel="noreferrer">
              {t.workspaceUi.openDriveFolder}
              {source.label
                ? ` · ${source.label}`
                : (w.driveSources?.length ?? 0) > 1
                  ? ` · ${driveFolderId(source.url)}`
                  : ''}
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
        <LoadingState size="compact" label={t.workspaceUi.groupingPending} />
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
      {allowPick && !annotationStep ? (
        <div className="proofing-stage-heading">
          <h3>{t.workspaceUi.choosePreviewPhotos}</h3>
          <p>
            {t.workspaceUi.selectionHint} {selectedCount}/{w.proofing.quota}
          </p>
        </div>
      ) : null}
      {annotationStep ? (
        <div className="proofing-stage-heading">
          <h3>{t.workspaceUi.annotateSelectedPhotos}</h3>
          <p className="muted">{t.workspaceUi.pinHint}</p>
        </div>
      ) : null}
      {allowPick &&
        !annotationStep &&
        currentSources.map((source) => {
          const key = source.id ?? source.url;
          const name = source.label || driveFolderId(source.url);
          return (
            <Area
              key={key}
              label={
                currentSources.length > 1
                  ? `${t.workspaceUi.driveSelectedPhotos} · ${name}`
                  : t.workspaceUi.driveSelectedPhotos
              }
              value={driveNames[key] ?? ''}
              onChange={(value) => setDriveNames((previous) => ({ ...previous, [key]: value }))}
              placeholder={t.workspaceUi.drivePhotoNamesHint}
              error={validNames ? undefined : t.workspaceUi.invalidDrivePhotoNames}
            />
          );
        })}
      {allowPick && possibleDuplicate && <p role="alert">{t.workspaceUi.duplicatePhotos}</p>}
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
      {annotationStep && annotationPhotos.length > 1 ? (
        <nav className="proofing-photo-nav" aria-label={t.workspaceUi.annotateSelectedPhotos}>
          <Action
            secondary
            disabled={currentAnnotationIndex === 0}
            onClick={() => setAnnotationIndex(currentAnnotationIndex - 1)}
          >
            {t.workspaceUi.previousPhoto}
          </Action>
          <span>
            {currentAnnotationIndex + 1}/{annotationPhotos.length}
          </span>
          <Action
            secondary
            disabled={currentAnnotationIndex === annotationPhotos.length - 1}
            onClick={() => setAnnotationIndex(currentAnnotationIndex + 1)}
          >
            {t.workspaceUi.nextPhoto}
          </Action>
        </nav>
      ) : null}
      <div
        className={`proofing-gallery-grid${annotationStep ? ' proofing-gallery-review' : allowPick ? ' proofing-gallery-select' : ''}`}
      >
        {displayedPhotos.slice(0, page * 48).map((i, index) => (
          <figure key={i.id} data-selected={selection.includes(i.id) || undefined}>
            {allowPick && !annotationStep ? (
              <button
                type="button"
                className="proofing-select-photo"
                aria-label={`${selection.includes(i.id) ? t.workspaceUi.unselectPhoto : t.workspaceUi.selectPhoto}: ${i.caption || i.id}`}
                aria-pressed={selection.includes(i.id)}
                disabled={!canPick(i.id)}
                onClick={() => changeSelection(i.id, !selection.includes(i.id))}
              >
                <img
                  loading="lazy"
                  src={i.thumbnailUrl ?? i.url}
                  alt={i.caption || t.booking.gallery}
                />
                <span className="proofing-selection-state">
                  {selection.includes(i.id)
                    ? t.workspaceUi.unselectPhoto
                    : t.workspaceUi.selectPhoto}
                </span>
              </button>
            ) : (
              <figcaption className="proofing-photo-caption">
                <strong>
                  {annotationStep ? currentAnnotationIndex + 1 : index + 1}.{' '}
                  {i.caption || t.booking.gallery}
                </strong>
              </figcaption>
            )}
            {allowPick && !annotationStep ? null : (
              <ProofingPhoto
                image={i}
                notes={w.photoFeedback.filter((item) => item.imageId === i.id)}
                editable={annotationStep}
                showFeedback={annotationStep}
                draft={drafts[i.id] ?? { general: '', pins: [] }}
                onDraftChange={(draft) => setDrafts((previous) => ({ ...previous, [i.id]: draft }))}
                onAddPin={(point) =>
                  setDrafts((previous) => {
                    const draft = previous[i.id] ?? { general: '', pins: [] };
                    return {
                      ...previous,
                      [i.id]: { ...draft, pins: [...draft.pins, { ...point, note: '' }] },
                    };
                  })
                }
                firstPinNumber={1}
              />
            )}
            {allowPick && !annotationStep ? (
              <figcaption className="proofing-photo-caption">
                <strong>
                  {index + 1}. {i.caption || t.booking.gallery}
                </strong>
              </figcaption>
            ) : null}
            {i.similarityGroupKey &&
            (groups.get(i.similarityGroupKey)?.length ?? 0) > 1 &&
            allowPick &&
            !annotationStep ? (
              <div className="proofing-group-action">
                <Action secondary onClick={() => setComparisonKey(i.similarityGroupKey!)}>
                  {t.workspaceUi.comparePhotos}
                </Action>
              </div>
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
      {!annotationStep && displayedPhotos.length > page * 48 && (
        <Action secondary onClick={() => setPage(page + 1)}>
          {t.design.loadMore}
        </Action>
      )}
      {w.roundNotes?.map((note) => (
        <p key={note.round}>
          {t.booking.round} {note.round} · {note.note}
        </p>
      ))}
      {annotationStep && (albumMode || (reviewing && currentDrive)) && (
        <>
          <Area label={t.workspaceUi.albumFeedback} value={albumNote} onChange={setAlbumNote} />
        </>
      )}
      {canSelect ? (
        <div className="row wrap proofing-step-actions">
          {annotationStep ? (
            <>
              {allowPick ? (
                <Action
                  secondary
                  disabled={choose.isPending}
                  onClick={() => {
                    setStep('select');
                    setPage(1);
                  }}
                >
                  {t.workspaceUi.changeSelection}
                </Action>
              ) : null}
              {annotationPhotos.length > 1 &&
              currentAnnotationIndex < annotationPhotos.length - 1 ? (
                <Action secondary onClick={() => setAnnotationIndex(currentAnnotationIndex + 1)}>
                  {t.workspaceUi.nextPhoto}
                </Action>
              ) : null}
              {currentAnnotationIndex === annotationPhotos.length - 1 ||
              annotationPhotos.length === 0 ? (
                <Action
                  pending={choose.isPending}
                  disabled={!canSubmit || !validFeedback}
                  onClick={() => choose.mutate()}
                >
                  {t.workspaceUi.sendSelectionFeedback}
                </Action>
              ) : null}
            </>
          ) : (
            <Action
              disabled={!canSubmit}
              onClick={() => {
                setStep('annotate');
                setPage(1);
                setAnnotationIndex(0);
              }}
            >
              {t.workspaceUi.continueToAnnotation}
            </Action>
          )}
        </div>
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
  showFeedback,
  draft,
  onDraftChange,
  onAddPin,
  firstPinNumber,
}: {
  image: Image;
  notes: PhotoFeedback[];
  editable: boolean;
  showFeedback: boolean;
  draft: PhotoDraft;
  onDraftChange: (draft: PhotoDraft) => void;
  onAddPin: (point: { x: number; y: number }) => void;
  firstPinNumber: number;
}) {
  const t = useStrings();
  const photo = (
    <FittedImage loading="lazy" src={image.url} alt={image.caption || t.booking.gallery} />
  );
  const pins = notes.filter((item) => item.x !== null && item.y !== null);
  const markers = (
    <>
      {pins.map((item, i) => (
        <span
          key={item.id}
          className="proofing-pin"
          style={{ left: `${item.x! * 100}%`, top: `${item.y! * 100}%` }}
          aria-hidden="true"
        >
          {firstPinNumber + i}
        </span>
      ))}
      {editable
        ? draft.pins.map((pin, i) => (
            <span
              key={i}
              className="proofing-pin"
              style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` }}
              aria-hidden="true"
            >
              {firstPinNumber + pins.length + i}
            </span>
          ))
        : null}
    </>
  );
  return (
    <div className={editable ? 'proofing-annotation-layout' : undefined}>
      <div className="proofing-frame">
        {editable ? (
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
              onAddPin(point);
            }}
          >
            {photo}
            {markers}
          </button>
        ) : (
          <div className="proofing-static-photo">
            {photo}
            {markers}
          </div>
        )}
      </div>
      {notes.length || showFeedback ? (
        <div className={showFeedback ? 'proofing-note-panel' : undefined}>
          {notes.length ? (
            <ul>
              {notes.map((item) => (
                <li key={item.id}>
                  {item.x === null ? '' : `${firstPinNumber + pins.indexOf(item)}. `}
                  {item.note}
                </li>
              ))}
            </ul>
          ) : null}
          {showFeedback ? (
            <div className="proofing-photo-feedback">
              <p className="muted">{t.workspaceUi.pinHint}</p>
              {draft.pins.map((pin, index) => (
                <div className="proofing-draft-pin" key={index}>
                  <Area
                    label={`${firstPinNumber + pins.length + index}. ${t.workspaceUi.pinNote}`}
                    value={pin.note}
                    onChange={(note) =>
                      onDraftChange({
                        ...draft,
                        pins: draft.pins.map((item, position) =>
                          position === index ? { ...item, note } : item,
                        ),
                      })
                    }
                  />
                  <Action
                    secondary
                    onClick={() =>
                      onDraftChange({
                        ...draft,
                        pins: draft.pins.filter((_, position) => position !== index),
                      })
                    }
                  >
                    {t.workspaceUi.removePin}
                  </Action>
                </div>
              ))}
              <Area
                label={t.workspaceUi.feedback}
                value={draft.general}
                onChange={(general) => onDraftChange({ ...draft, general })}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
