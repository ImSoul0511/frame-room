import {
  driveFolderId,
  isValidSelectionCount,
  proofingStage,
  type selectionInputSchema,
} from '@frameroom/shared';
import { z } from 'zod';
import { useAuth } from '../../lib/auth';
import { readDraft, readTabDraft, writeDraft, writeTabDraft } from '../../lib/tab-draft';
import { useEffect, useRef, useState, useId, type CSSProperties, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Image, PhotoFeedback, Workspace } from '../../lib/types';
import { api, post, upload } from '../../lib/api';
import { useFileTransfer } from './use-file-transfer';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { FittedImage } from '../../components/FittedImage';
import { ExpandPhoto, PhotoViewer, MarkerVisibilityButton } from '../../components/PhotoViewer';
import {
  Action,
  Area,
  Feedback,
  Field,
  FilePicker,
  Form,
  Modal,
  Provenance,
} from '../../components/ui';
import { env } from '../../lib/env';
import { downloadDriveEdit } from './drive-previews';
import {
  galleryPreviewPhotos,
  previousPhotoVersion,
  proofingReviewPhotos,
  retouchPhotos,
} from './retouch';
import { PhotoGroups, previewGroups, PreviewThumbnail } from './PhotoGroups';
import { PhotoComparison } from './PhotoComparison';
import { PreviewSources } from './PreviewSources';
import { matchesWorkspace, useWorkspacePath } from './use-booking-workspace';
import './proofing-groups.css';

type DraftPin = { x: number; y: number; note: string };
type PhotoDraft = { general: string; pins: DraftPin[] };
type ReplacementUpload = {
  file?: File;
  link?: string;
  submissionId: string;
  storagePath?: string;
};

const proofDraft = z.object({
  selection: z.array(z.string()),
  albumNote: z.string(),
  driveNames: z.record(z.string()),
  step: z.enum(['select', 'annotate']),
  annotationIndex: z.number().int().nonnegative(),
  drafts: z.record(
    z.object({
      general: z.string(),
      pins: z.array(z.object({ x: z.number(), y: z.number(), note: z.string() })),
    }),
  ),
});

export function GalleryPanel({
  workspace: w,
  onUploadBusyChange,
}: {
  workspace: Workspace;
  onUploadBusyChange?: (busy: boolean) => void;
}) {
  const { session } = useAuth();
  const draftKey = `proof:${session?.user.id}:${w.booking.id}:${w.gallery?.round ?? 1}`;
  const workspacePath = useWorkspacePath(w.booking.id);
  const client = useQueryClient();
  // The optimistic status change remounts the editor before the server responds.
  const choose = useTask(async (payload: z.input<typeof selectionInputSchema>) => {
    await post(`/v1/bookings/${w.booking.id}/selections`, payload);
    writeDraft(draftKey, undefined, 'localStorage');
    writeTabDraft(draftKey, undefined);
    await client.invalidateQueries({
      queryKey: ['api', session?.user.id, workspacePath],
    });
  });
  return (
    <GalleryEditor
      key={`${draftKey}:${w.gallery?.status}`}
      draftKey={draftKey}
      choose={choose}
      workspace={w}
      onUploadBusyChange={onUploadBusyChange}
    />
  );
}
function GalleryEditor({
  draftKey,
  choose,
  workspace: w,
  onUploadBusyChange,
}: {
  draftKey: string;
  choose: ReturnType<typeof useTask<z.input<typeof selectionInputSchema>>>;
  workspace: Workspace;
  onUploadBusyChange?: (busy: boolean) => void;
}) {
  const t = useStrings();
  const client = useQueryClient();
  const [duplicateConfirmed, setDuplicateConfirmed] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  const canSelect = w.isClient && w.gallery?.status === 'open_for_selection';
  const [saved] = useState(() =>
    canSelect
      ? (readTabDraft(draftKey, proofDraft) ?? readDraft(draftKey, proofDraft, 'localStorage'))
      : undefined,
  );
  const [selection, setSelection] = useState<string[]>(() => {
    if (!saved) return w.selections.map((s) => s.imageId);
    const available = new Set(w.images.map((image) => image.id));
    return saved.selection.filter((id) => available.has(id));
  });
  const chosen = new Set(canSelect ? selection : w.selections.map((s) => s.imageId));
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [albumNote, setAlbumNote] = useState(saved?.albumNote ?? '');
  const [driveNames, setDriveNames] = useState<Record<string, string>>(saved?.driveNames ?? {});
  const [compact, setCompact] = useState(false);
  const [groupFilter, setGroupFilter] = useState('');
  const [sourcesBusy, setSourcesBusy] = useState(false);
  const [replacements, setReplacements] = useState(new Set<string>());
  const replacementBusy = (id: string, busy: boolean) => {
    setReplacements((previous) => {
      const next = new Set(previous);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  useEffect(() => {
    onUploadBusyChange?.(sourcesBusy);
    return () => onUploadBusyChange?.(false);
  }, [onUploadBusyChange, sourcesBusy]);
  const [page, setPage] = useState(1);
  const [step, setStep] = useState<'select' | 'annotate'>(saved?.step ?? 'select');
  const [annotationIndex, setAnnotationIndex] = useState(saved?.annotationIndex ?? 0);
  const [drafts, setDrafts] = useState<Record<string, PhotoDraft>>(saved?.drafts ?? {});
  const [comparisonKey, setComparisonKey] = useState<string>();
  const [viewerId, setViewerId] = useState<string>();
  const [viewerGroup, setViewerGroup] = useState<string>();
  const b = w.booking;
  const submitted =
    b.status === 'proofing' && w.gallery?.status === 'selection_submitted' ? w.gallery : null;
  const stage = submitted && proofingStage(w.proofing, submitted);
  const receipt = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (choose.isSuccess) receipt.current?.focus();
  }, [choose.isSuccess]);
  const remove = useTask(async (id: string) => {
    await api(`/v1/bookings/${b.id}/gallery-images/${id}`, { method: 'DELETE' });
    await client.invalidateQueries({
      predicate: ({ queryKey }) => matchesWorkspace(queryKey[2], b.id),
    });
  });
  const retryGroups = useTask(async () => {
    await post(`/v1/bookings/${b.id}/gallery-groups/retry`);
    await client.invalidateQueries({
      predicate: ({ queryKey }) => matchesWorkspace(queryKey[2], b.id),
    });
  });
  const approve = useTask(async () => post(`/v1/bookings/${b.id}/selections/approve`));
  const reopen = useTask(async () => post(`/v1/bookings/${b.id}/selections/reopen`));
  const requestRevision = useTask(async () =>
    post(`/v1/bookings/${b.id}/selections/revision-request`),
  );
  useEffect(() => {
    if (!canSelect) return;
    const hasInput =
      selection.length ||
      albumNote ||
      Object.values(driveNames).some(Boolean) ||
      Object.keys(drafts).length;
    const draft = hasInput
      ? { selection, albumNote, driveNames, step, annotationIndex, drafts }
      : undefined;
    const ok = writeDraft(draftKey, draft, 'localStorage');
    writeTabDraft(draftKey, ok ? undefined : draft);
    queueMicrotask(() => setSaveFailed(!ok));
  }, [canSelect, draftKey, selection, albumNote, driveNames, step, annotationIndex, drafts]);
  const albumMode = w.proofing.mode === 'album' || w.proofing.quota === 0;
  const round = w.gallery?.round ?? 1;
  const preparing = b.status === 'proofing' && round > 1 && w.gallery?.status === 'draft';
  const publish = useTask(async () => {
    await post(`/v1/bookings/${b.id}/gallery/publish`, { round });
    await client.invalidateQueries({
      predicate: ({ queryKey }) => matchesWorkspace(queryKey[2], b.id),
    });
  });
  const retouch = retouchPhotos(w);
  const currentSources = (w.driveSources ?? []).filter((source) => source.round === round);
  const currentDrive = currentSources[0];
  const reviewing = Boolean(!albumMode && w.proofing.mode && round > 1);
  const canReselect = !albumMode && !w.proofing.mode;
  const revision = canReselect
    ? t.booking.reselection
    : w.proofing.mode === 'print'
      ? t.booking.printLayout
      : t.booking.photoRevision;
  const allowPick = canSelect && !reviewing && !albumMode;
  const legacyReselection =
    !w.proofing.mode &&
    b.status === 'proofing' &&
    round > 1 &&
    w.gallery?.status === 'open_for_selection';
  const canUpload = w.isProvider && (b.status === 'in_progress' || preparing || legacyReselection);
  const visibleImages = galleryPreviewPhotos(w);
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
    ...visibleImages.filter((image) => chosen.has(image.id)).map((image) => image.caption ?? ''),
  ]
    .filter(Boolean)
    .map((name) => name.normalize('NFC').trim().toLowerCase());
  const possibleDuplicate =
    namedPhotos.length > 0 && new Set(selectedNames).size !== selectedNames.length;
  const duplicateKey = JSON.stringify([selection, pickedSources]);
  const checkDuplicates = allowPick && possibleDuplicate && duplicateConfirmed !== duplicateKey;
  const excluded = allowPick
    ? visibleImages.filter(
        (image) =>
          !chosen.has(image.id) &&
          (drafts[image.id]?.general.trim() || drafts[image.id]?.pins.length),
      )
    : [];
  const selectedCount = allowPick ? selection.length + namedPhotos.length : 0;
  const editablePhotos = visibleImages.filter((image) => (image.proofRound ?? 1) === round);
  const reviewIds = new Set(visibleImages.map((image) => image.id));
  const activeDrafts = Object.entries(drafts).filter(([imageId]) =>
    allowPick ? chosen.has(imageId) : !reviewing || reviewIds.has(imageId),
  );
  const feedback = activeDrafts.flatMap(([imageId, draft]) => [
    ...(draft.general.trim() ? [{ imageId, note: draft.general.trim(), x: null, y: null }] : []),
    ...draft.pins
      .filter((pin) => pin.note.trim())
      .map((pin) => ({ imageId, note: pin.note.trim(), x: pin.x, y: pin.y })),
  ]);
  const invalidNotes = activeDrafts.filter(
    ([, draft]) =>
      draft.general.length > 1000 ||
      draft.pins.some((pin) => !pin.note.trim() || pin.note.length > 1000),
  );
  const validFeedback = invalidNotes.length === 0 && albumNote.trim().length <= 2000;
  const hasFeedback = Boolean(feedback.length || albumNote.trim());
  const directApproval = !allowPick && !hasFeedback && invalidNotes.length === 0;
  const submit = () =>
    choose.mutate({
      round,
      ...(directApproval ? { approve: true } : {}),
      imageIds: allowPick ? selection : [],
      albumNote,
      ...(namedPhotos.length
        ? pickedSources.every((source) => source.sourceId)
          ? {
              driveSelections: pickedSources.map(({ sourceId, names }) => ({
                sourceId: sourceId!,
                names,
              })),
            }
          : { drivePhotoNames: namedPhotos }
        : {}),
      feedback,
    });
  const groups = previewGroups(visibleImages);
  const groupNumbers = new Map([...groups.keys()].map((key, index) => [key, index + 1]));
  const groupLeads = new Map<string, string>();
  const groupSelections = new Map<string, number>();
  for (const [key, images] of groups) {
    const picks = images.filter((image) => chosen.has(image.id));
    groupLeads.set(key, (picks[0] ?? images[0]).id);
    groupSelections.set(key, picks.length);
  }
  const annotationStep = canSelect && (!allowPick || (step === 'annotate' && selectedCount > 0));
  const showGrouping = round === 1 && !annotationStep && !submitted;
  const reviewPhotos = proofingReviewPhotos(visibleImages, allowPick ? chosen : undefined);
  const canAnnotatePhoto = (id: string) => annotationStep && (!reviewing || reviewIds.has(id));
  const candidates = annotationStep
    ? reviewPhotos
    : selectedOnly && submitted
      ? visibleImages.filter((photo) => chosen.has(photo.originalImageId ?? photo.id))
      : visibleImages;
  const availableGroups = previewGroups(candidates);
  const activeGroup = showGrouping ? availableGroups.get(groupFilter) : undefined;
  const singlePhoto = annotationStep || !allowPick;
  const annotationPhotos = annotationStep ? (activeGroup ?? reviewPhotos) : candidates;
  const currentAnnotationIndex = Math.min(
    annotationIndex,
    Math.max(0, annotationPhotos.length - 1),
  );
  const displayedPhotos = singlePhoto
    ? annotationPhotos.slice(currentAnnotationIndex, currentAnnotationIndex + 1)
    : activeGroup
      ? activeGroup
      : compact && allowPick
        ? visibleImages.filter(
            (photo) =>
              !photo.similarityGroupKey ||
              !groupLeads.has(photo.similarityGroupKey) ||
              groupLeads.get(photo.similarityGroupKey) === photo.id,
          )
        : candidates;
  // Keep a pending replacement mounted when the photographer moves to another frame.
  // Unmounting aborts its transfer and loses the retry action.
  const frames = displayedPhotos.slice(0, page * 48);
  if (singlePhoto && replacements.size) {
    for (const photo of annotationPhotos) {
      if (photo !== displayedPhotos[0] && replacements.has(photo.originalImageId ?? photo.id))
        frames.push(photo);
    }
  }
  const groupKey = visibleImages.find((photo) => photo.id === comparisonKey)?.similarityGroupKey;
  const expandedGroup = showGrouping && viewerGroup ? groups.get(viewerGroup) : undefined;
  const viewerPhotos = singlePhoto ? annotationPhotos : (expandedGroup ?? displayedPhotos);
  const viewerIndex = viewerId ? viewerPhotos.findIndex((photo) => photo.id === viewerId) : -1;
  const viewed = viewerPhotos[viewerIndex];
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = strip.current;
    const current = row?.querySelector<HTMLElement>('[aria-current]');
    if (!row || !current) return;
    const bounds = row.getBoundingClientRect();
    const item = current.getBoundingClientRect();
    if (item.left < bounds.left || item.right > bounds.right)
      row.scrollLeft += item.left - bounds.left - (bounds.width - item.width) / 2;
  }, [currentAnnotationIndex, singlePhoto, groupFilter]);
  const compared = groupKey ? groups.get(groupKey) : undefined;
  const canPick = (id: string) =>
    !canSelect || albumMode || selectedCount < w.proofing.quota || chosen.has(id);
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
  const needsPreview = !allowPick && round > 1 && !hasRoundImages && !currentDrive;
  const canSubmit =
    validNames && isValidSelectionCount(selectedCount, w.proofing, round) && !needsPreview;
  const [confirmSkip, setConfirmSkip] = useState(false);
  const skipped = w.gallery?.skippedRetouch;
  const picking = allowPick && !annotationStep;
  const reviewTitle = allowPick ? t.workspaceUi.annotateSelectedPhotos : t.workspaceUi.reviewProof;
  const roundHasNotes =
    w.photoFeedback.some((note) => note.round === round) ||
    w.roundNotes?.some((note) => note.round === round);
  const canPrepareRevision = Boolean(
    submitted &&
    (stage === 'revisionRequested' ||
      (round > 1 &&
        roundHasNotes &&
        submitted.approvedRound !== round &&
        round <= w.proofing.revisions)),
  );
  const submissionReceipt = skipped
    ? t.workspaceUi.skipConfirmed
    : reviewing || albumMode
      ? w.gallery?.approvedRound === round
        ? t.workspaceUi.proofAccepted
        : roundHasNotes
          ? t.workspaceUi.feedbackSent
          : t.workspaceUi.noNewNotes
      : t.site.sentSelection;
  const grouping = ['pending', 'running'].includes(w.gallery?.groupingStatus ?? '');
  const canOrganize =
    w.isProvider && ['in_progress', 'proofing'].includes(b.status) && editablePhotos.length > 1;
  const uploadBlocked = sourcesBusy || replacements.size > 0 || remove.isPending;
  const originalById = new Map(
    w.images.map((photo) => [photo.id, photo.originalImageId ?? photo.id]),
  );
  const photoNavigation =
    singlePhoto && annotationPhotos.length > 1 ? (
      <nav className="proofing-photo-nav proofing-review-navigation" aria-label={reviewTitle}>
        <button
          type="button"
          disabled={currentAnnotationIndex === 0}
          onClick={() => setAnnotationIndex(currentAnnotationIndex - 1)}
          aria-label={t.workspaceUi.previousPhoto}
        >
          ‹
        </button>
        <div className="proofing-filmstrip" ref={strip}>
          {annotationPhotos.map((photo, index) => (
            <button
              key={photo.id}
              type="button"
              aria-current={index === currentAnnotationIndex ? 'true' : undefined}
              onClick={() => setAnnotationIndex(index)}
              aria-label={`${t.profileUi.photo} ${index + 1}`}
            >
              <PreviewThumbnail photo={photo} decorative />
              <span>
                {index + 1}
                {drafts[photo.id]?.general.trim() || drafts[photo.id]?.pins.length ? ' ✓' : ''}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={currentAnnotationIndex === annotationPhotos.length - 1}
          onClick={() => setAnnotationIndex(currentAnnotationIndex + 1)}
          aria-label={t.workspaceUi.nextPhoto}
        >
          ›
        </button>
        <small className="proofing-navigation-count">
          {currentAnnotationIndex + 1} / {annotationPhotos.length}
        </small>
      </nav>
    ) : null;
  return (
    <div
      className={
        annotationStep ? 'gallery-workspace gallery-workspace-annotation' : 'gallery-workspace'
      }
      onKeyDown={(event) => {
        if (
          !singlePhoto ||
          viewerId ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') ||
          (event.target as HTMLElement).closest(
            'input, textarea, select, dialog, [contenteditable="true"], [role="dialog"]',
          )
        )
          return;
        event.preventDefault();
        setAnnotationIndex(
          Math.max(
            0,
            Math.min(
              annotationPhotos.length - 1,
              currentAnnotationIndex + (event.key === 'ArrowRight' ? 1 : -1),
            ),
          ),
        );
      }}
    >
      <header className="gallery-workspace-header">
        <div className="section-header booking-gallery-heading">
          <h2>{picking ? t.workspaceUi.choosePreviewPhotos : t.booking.gallery}</h2>
          {w.gallery ? (
            <span className="booking-gallery-round">
              {t.booking.round} {w.gallery.round}
            </span>
          ) : null}
          {picking && (
            <p aria-live="polite" className="proofing-count">
              <strong>
                {t.workspaceUi.selectionHint} {selectedCount}/{w.proofing.quota}
              </strong>
              {w.proofing.quota > 0 && (
                <progress
                  aria-label={t.workspaceUi.selectionHint}
                  max={w.proofing.quota}
                  value={Math.min(selectedCount, w.proofing.quota)}
                />
              )}
              {selectedCount < w.proofing.quota && (
                <small>
                  {t.site.photosLeft.replace('{count}', String(w.proofing.quota - selectedCount))}
                </small>
              )}
            </p>
          )}
        </div>
        {canSelect && needsPreview ? (
          <p className="proofing-status-message" role="status">
            {t.workspaceUi.waitingForProof}
          </p>
        ) : annotationStep ? (
          <div className="proofing-stage-heading">
            {annotationPhotos[currentAnnotationIndex] &&
              canAnnotatePhoto(annotationPhotos[currentAnnotationIndex].id) && (
                <p className="muted">{t.workspaceUi.pinHint}</p>
              )}
            {pickedSources.map((source) => (
              <p key={source.sourceId}>
                <strong>
                  {currentSources.find((item) => item.id === source.sourceId)?.label ||
                    t.site.reviewNames}
                </strong>{' '}
                · {source.names.join(', ')}
              </p>
            ))}
          </div>
        ) : null}
      </header>
      {picking &&
        round === 1 &&
        w.proofing.mode === 'select' &&
        (hasRoundImages || currentDrive) && (
          <div className="skip-retouch">
            <Action secondary disabled={choose.isPending} onClick={() => setConfirmSkip(true)}>
              {t.workspaceUi.skipRetouch}
            </Action>
            {confirmSkip && (
              <Modal title={t.workspaceUi.skipQuestion} onClose={() => setConfirmSkip(false)}>
                <p>{t.workspaceUi.skipExplanation}</p>
                <div className="row wrap skip-retouch-confirm">
                  <Action secondary onClick={() => setConfirmSkip(false)}>
                    {t.cancel}
                  </Action>
                  <Action
                    pending={choose.isPending}
                    onClick={() => {
                      setConfirmSkip(false);
                      choose.mutate({ round, imageIds: [], skipRetouch: true });
                    }}
                  >
                    {t.workspaceUi.confirmSkip}
                  </Action>
                </div>
              </Modal>
            )}
          </div>
        )}
      {skipped && w.isProvider && (
        <p className="proofing-status-message" role="status">
          {t.workspaceUi.skipConfirmed}
        </p>
      )}
      {preparing && w.isClient && (
        <p className="proofing-status-message" role="status">
          {t.workspaceUi.waitingForProof}
        </p>
      )}
      {w.isProvider &&
        round > 1 &&
        w.proofing.mode &&
        w.gallery?.status === 'open_for_selection' && (
          <p className="proofing-status-message" role="status">
            {t.workspaceUi.publishedProof}
          </p>
        )}
      <Feedback
        error={
          publish.error ??
          remove.error ??
          retryGroups.error ??
          reopen.error ??
          requestRevision.error ??
          approve.error
        }
      />
      {showGrouping && grouping && editablePhotos.length > 1 ? (
        <p className="proofing-status-message" role="status">
          {t.workspaceUi.groupingPending}
        </p>
      ) : null}
      {showGrouping && w.gallery?.groupingStatus === 'failed' && editablePhotos.length > 1 ? (
        <div className="proofing-status-message row wrap" role="status">
          <p>{t.workspaceUi.groupingFailed}</p>
          {w.isProvider ? (
            <Action secondary pending={retryGroups.isPending} onClick={() => retryGroups.mutate()}>
              {t.workspaceUi.retryGrouping}
            </Action>
          ) : null}
        </div>
      ) : null}
      {showGrouping &&
        !groups.size &&
        editablePhotos.length > 1 &&
        w.gallery?.groupingStatus === 'ready' && (
          <p className="proofing-status-message">{t.workspaceUi.noGroups}</p>
        )}
      {showGrouping && canOrganize && !grouping && (
        <PhotoGroups
          bookingId={b.id}
          round={round}
          photos={w.images.filter((photo) => (photo.proofRound ?? 1) === round)}
        />
      )}
      {submitted && w.isProvider && !roundHasNotes && (reviewing || albumMode) && (
        <p className="proofing-status-message">{t.workspaceUi.noNewNotes}</p>
      )}
      {submitted && w.isClient && (
        <p className="proofing-status-message" role="status" ref={receipt} tabIndex={-1}>
          {choose.isPending
            ? t.messaging.sending
            : stage === 'revisionRequested'
              ? revision.waiting
              : submissionReceipt}
        </p>
      )}
      {submitted && !choose.isPending && (
        <section className="proofing-review-actions">
          {w.isClient && stage === 'preparingDelivery' && (
            <p role="status">{t.workspaceUi.waitingForDelivery}</p>
          )}
          {w.isProvider && canPrepareRevision && (
            <p>{retouch?.length ? t.workspaceUi.retouchHint : revision.hint}</p>
          )}
          <div className="row wrap">
            {w.isClient &&
              (stage === 'awaitingSelectionApproval' || stage === 'awaitingProofApproval') && (
                <Action
                  pending={approve.isPending}
                  disabled={requestRevision.isPending}
                  onClick={() => approve.mutate()}
                >
                  {stage === 'awaitingSelectionApproval'
                    ? t.workspaceUi.confirmSelection
                    : t.workspaceUi.approveProof}
                </Action>
              )}
            {w.isClient &&
              !skipped &&
              stage !== 'revisionRequested' &&
              round <= Math.max(w.proofing.mode === 'print' ? 1 : 0, w.proofing.revisions) && (
                <Action
                  secondary={stage !== 'awaitingLayoutRequest'}
                  pending={requestRevision.isPending}
                  disabled={approve.isPending}
                  onClick={() => requestRevision.mutate()}
                >
                  {stage === 'awaitingLayoutRequest'
                    ? t.workspaceUi.requestLayout
                    : revision.request}
                </Action>
              )}
            {w.isProvider && canPrepareRevision && (
              <Action pending={reopen.isPending} onClick={() => reopen.mutate()}>
                {revision.prepare}
              </Action>
            )}
          </div>
          {w.isClient && stage === 'awaitingSelectionApproval' && (
            <p>{t.workspaceUi.confirmSelectionHint}</p>
          )}
          {!retouch && chosen.size > 0 && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={selectedOnly}
                onChange={(event) => {
                  setSelectedOnly(event.target.checked);
                  setPage(1);
                }}
              />
              {t.workspaceUi.selectedOnly} ({chosen.size})
            </label>
          )}
        </section>
      )}
      {picking &&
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
      {picking && selectedCount >= w.proofing.quota && (
        <p role="status" className="proofing-status-message">
          {selectedCount > w.proofing.quota ? t.errors.selection_quota : t.site.selectionLimit}
        </p>
      )}
      {allowPick && possibleDuplicate && (
        <div className="notice">
          <p role="alert">{t.workspaceUi.duplicatePhotos}</p>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={!checkDuplicates}
              onChange={(e) => setDuplicateConfirmed(e.target.checked ? duplicateKey : '')}
            />
            {t.site.duplicateCheck}
          </label>
        </div>
      )}
      {showGrouping && availableGroups.size > 0 && (
        <nav className="proofing-group-filters" aria-label={t.workspaceUi.photoGroups}>
          {['', ...availableGroups.keys()].map((key) => (
            <button
              key={key}
              type="button"
              className="chip"
              disabled={replacements.size > 0}
              aria-pressed={activeGroup ? key === groupFilter : !key}
              onClick={() => {
                setGroupFilter(key);
                setPage(1);
                setAnnotationIndex(0);
                setCompact(false);
              }}
            >
              {key ? t.site.photoGroup + ' ' + groupNumbers.get(key) : t.workspaceUi.allPhotos}
              {' · '}
              {key ? availableGroups.get(key)?.length : candidates.length}
            </button>
          ))}
        </nav>
      )}
      {picking && !activeGroup && groups.size > 0 && (
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={compact}
            onChange={(event) => {
              setCompact(event.target.checked);
              setPage(1);
            }}
          />
          {t.site.compactPhotos} · {displayedPhotos.length}/{visibleImages.length}
        </label>
      )}
      {viewed && (
        <PhotoViewer
          startFullscreen
          zoomable={annotationStep}
          onMark={
            canAnnotatePhoto(viewed.id) && canSelect
              ? (point) =>
                  setDrafts((previous) => {
                    const draft = previous[viewed.id] ?? { general: '', pins: [] };
                    return {
                      ...previous,
                      [viewed.id]: { ...draft, pins: [...draft.pins, { ...point, note: '' }] },
                    };
                  })
              : undefined
          }
          marks={[
            ...w.photoFeedback
              .filter((note) => note.imageId === viewed.id && note.x !== null && note.y !== null)
              .map((note) => ({ x: note.x!, y: note.y! })),
            ...(drafts[viewed.id]?.pins ?? []),
          ]}
          photos={viewerPhotos.map((photo, index) => ({
            ...photo,
            caption: `${t.profileUi.photo} ${index + 1}`,
          }))}
          index={viewerIndex}
          onClose={() => {
            setViewerId(undefined);
            setViewerGroup(undefined);
          }}
          onChange={(index) => {
            setViewerId(viewerPhotos[index].id);
            if (singlePhoto) setAnnotationIndex(index);
          }}
        >
          {canAnnotatePhoto(viewed.id) && <small>{t.workspaceUi.pinHint}</small>}
          {showGrouping &&
            viewed.similarityGroupKey &&
            groupNumbers.has(viewed.similarityGroupKey) && (
              <small>
                {t.site.photoGroup} {groupNumbers.get(viewed.similarityGroupKey)}
              </small>
            )}
          {picking &&
            (canPick(viewed.id) ? (
              <button
                type="button"
                aria-pressed={chosen.has(viewed.id)}
                onClick={() => changeSelection(viewed.id, !chosen.has(viewed.id))}
              >
                {chosen.has(viewed.id) ? t.workspaceUi.unselectPhoto : t.workspaceUi.selectPhoto}
              </button>
            ) : (
              <small>{t.site.selectionLimit}</small>
            ))}
        </PhotoViewer>
      )}
      {showGrouping && compared && compared.length > 1 ? (
        <PhotoComparison
          key={comparisonKey}
          initialPhotoId={comparisonKey}
          photos={compared}
          selected={selection}
          canPick={canPick}
          onPick={picking ? changeSelection : undefined}
          onClose={() => setComparisonKey(undefined)}
        />
      ) : null}
      <div
        className={`proofing-gallery-grid${annotationStep ? ' proofing-gallery-review' : allowPick ? ' proofing-gallery-select' : ''}`}
      >
        {frames.map((i, index) => (
          <figure
            key={i.originalImageId ?? i.id}
            className={!picking && !annotationStep ? 'proofing-retouch-card' : undefined}
            style={
              singlePhoto && index > 0
                ? { display: 'none' }
                : i.width && i.height
                  ? ({
                      '--proof-width': `calc(${i.width / i.height} * min(70svh, 42rem))`,
                    } as CSSProperties)
                  : undefined
            }
            data-selected={chosen.has(i.originalImageId ?? i.id) || undefined}
          >
            {picking ? (
              <div className="proofing-preview">
                <button
                  type="button"
                  className="proofing-select-photo"
                  aria-label={`${chosen.has(i.id) ? t.workspaceUi.unselectPhoto : t.workspaceUi.selectPhoto}: ${t.profileUi.photo} ${index + 1}`}
                  aria-pressed={chosen.has(i.id)}
                  disabled={!canPick(i.id)}
                  onClick={() => changeSelection(i.id, !chosen.has(i.id))}
                >
                  <PreviewThumbnail photo={i} />
                  {!chosen.has(i.id) && <span className="proof-check" aria-hidden="true" />}
                  {chosen.has(i.id) && (
                    <span className="proofing-selection-state" aria-hidden="true">
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m5 12 4 4L19 6" />
                      </svg>
                    </span>
                  )}
                </button>
                <ExpandPhoto
                  caption={`${t.profileUi.photo} ${index + 1}`}
                  onClick={() => {
                    setViewerGroup(compact ? (i.similarityGroupKey ?? undefined) : undefined);
                    setViewerId(i.id);
                  }}
                />
              </div>
            ) : (
              <figcaption className="proofing-photo-caption">
                <strong>
                  {t.profileUi.photo} {singlePhoto ? currentAnnotationIndex + 1 : index + 1}
                </strong>
                {i.originalImageId ? (
                  <span>{t.workspaceUi.editedPhoto}</span>
                ) : (
                  submitted && chosen.has(i.id) && <span>{t.booking.selected}</span>
                )}
              </figcaption>
            )}
            {picking ? null : (
              <ProofingPhoto
                image={i}
                previousImage={previousPhotoVersion(w.images, i)}
                onExpand={() => setViewerId(i.id)}
                notes={w.photoFeedback.filter((item) => item.imageId === i.id)}
                previousNotes={w.photoFeedback.filter(
                  (item) =>
                    item.imageId !== i.id &&
                    originalById.get(item.imageId) === (i.originalImageId ?? i.id) &&
                    item.round < round,
                )}
                editable={canAnnotatePhoto(i.id)}
                showFeedback={canAnnotatePhoto(i.id)}
                navigation={photoNavigation}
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
            {picking ? (
              <figcaption className="proofing-photo-caption">
                <strong>
                  {t.profileUi.photo} {(compact ? visibleImages.indexOf(i) : index) + 1}
                </strong>
              </figcaption>
            ) : null}
            {showGrouping &&
            i.similarityGroupKey &&
            (groups.get(i.similarityGroupKey)?.length ?? 0) > 1 ? (
              <div className="proofing-group-action">
                <small>
                  {t.site.photoGroup} {groupNumbers.get(i.similarityGroupKey)}
                </small>
                {compact && picking && (
                  <small>
                    {groupSelections.get(i.similarityGroupKey)} {t.site.inGroupSelected}
                  </small>
                )}
                <Action secondary onClick={() => setComparisonKey(i.id)}>
                  {t.workspaceUi.comparePhotos +
                    ' (' +
                    groups.get(i.similarityGroupKey)!.length +
                    ')'}
                </Action>
              </div>
            ) : null}
            {canUpload && retouch && chosen.has(i.originalImageId ?? i.id) && (
              <ReplacementPhotoPicker
                bookingId={b.id}
                round={round}
                originalImageId={i.originalImageId ?? i.id}
                onBusyChange={replacementBusy}
                saved={Boolean(i.originalImageId) && i.proofRound === round}
                locked={
                  publish.isPending ||
                  publish.isSuccess ||
                  w.photoFeedback.some((note) => note.imageId === i.id && note.round === round)
                }
              />
            )}
            {canUpload &&
            !retouch?.length &&
            (i.proofRound ?? 1) === round &&
            !w.photoFeedback.some((note) => note.imageId === i.id) ? (
              <button
                type="button"
                className="proofing-delete-action"
                aria-label={`${t.workspaceUi.deletePhoto}: ${t.profileUi.photo} ${singlePhoto ? currentAnnotationIndex + 1 : index + 1}`}
                title={t.workspaceUi.deletePhoto}
                disabled={
                  publish.isPending ||
                  publish.isSuccess ||
                  (remove.isPending && remove.variables === i.id)
                }
                onClick={() => {
                  if (
                    window.confirm(
                      `${t.workspaceUi.deletePhoto} · ${t.profileUi.photo} ${index + 1}?`,
                    )
                  )
                    remove.mutate(i.id);
                }}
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
      {annotationStep && !allowPick && !needsPreview && (
        <section className="proofing-album-feedback">
          <Area
            label={t.workspaceUi.albumFeedback}
            value={albumNote}
            onChange={setAlbumNote}
            error={albumNote.trim().length > 2000 ? t.site.noteLimit : undefined}
          />
        </section>
      )}
      {canSelect ? (
        <>
          <Feedback error={choose.error} />
          {excluded.length > 0 && (
            <p role="status" className="proofing-status-message">
              {t.site.excludedNotes} ·{' '}
              {excluded
                .map((image) => `${t.profileUi.photo} ${visibleImages.indexOf(image) + 1}`)
                .join(', ')}
            </p>
          )}
          {checkDuplicates && (
            <div role="alert" className="notice error">
              {t.site.duplicateCheck}
            </div>
          )}
          <div className="row wrap proofing-step-actions">
            {saveFailed ? (
              <small role="alert">{t.site.draftError}</small>
            ) : (
              (selectedCount > 0 || albumNote || feedback.length > 0) && (
                <small role="status" className="muted">
                  {t.site.localDraft}
                </small>
              )
            )}
            {annotationStep && allowPick && (
              <Action
                secondary
                disabled={choose.isPending}
                onClick={() => {
                  setStep('select');
                  setGroupFilter('');
                  setPage(1);
                }}
              >
                {t.workspaceUi.changeSelection}
              </Action>
            )}
            {picking && canSubmit && !checkDuplicates && (
              <Action
                onClick={() => {
                  setStep('annotate');
                  setGroupFilter('');
                  setPage(1);
                  setAnnotationIndex(0);
                }}
              >
                {reviewPhotos.length ? t.workspaceUi.continueToAnnotation : t.site.reviewPhotos}
              </Action>
            )}
            {annotationStep && invalidNotes.length > 0 && (
              <>
                <small role="status">{t.workspaceUi.incompletePhotoNotes}</small>
                <Action
                  secondary
                  onClick={() => {
                    const index = annotationPhotos.findIndex(
                      (photo) => photo.id === invalidNotes[0][0],
                    );
                    if (index >= 0) setAnnotationIndex(index);
                  }}
                >
                  {t.workspaceUi.checkPhotoNotes}
                </Action>
              </>
            )}
            {annotationStep && (
              <Action
                pending={choose.isPending}
                disabled={!canSubmit || !validFeedback || checkDuplicates}
                onClick={submit}
              >
                {allowPick
                  ? t.workspaceUi.sendSelectionFeedback
                  : directApproval
                    ? t.workspaceUi.approveProof
                    : round > 1 && round <= w.proofing.revisions
                      ? revision.request
                      : t.workspaceUi.sendFeedback}
              </Action>
            )}
          </div>
        </>
      ) : null}
      {canUpload ? (
        <section className="proofing-upload-workspace">
          <PreviewSources
            driveOnly={Boolean(retouch?.length)}
            bookingId={b.id}
            round={round}
            sources={currentSources}
            onBusyChange={setSourcesBusy}
            disabled={publish.isPending || publish.isSuccess}
          />
          {preparing && canUpload && (
            <div className="proofing-publish">
              <Action
                pending={publish.isPending}
                disabled={uploadBlocked || publish.isSuccess || (!hasRoundImages && !currentDrive)}
                onClick={() => publish.mutate()}
              >
                {t.workspaceUi.publishProof}
              </Action>
            </div>
          )}
        </section>
      ) : null}
      {w.driveSources
        ?.filter(
          (source) =>
            (!canUpload || source.round !== round) &&
            (!retouch || source.round === round || source.selectedNames.length),
        )
        .map((source) => (
          <div className="preview-drive" key={source.id ?? source.url}>
            <a className="button-link" href={source.url} target="_blank" rel="noreferrer">
              {source.round > 1 ? t.workspaceUi.openDriveLink : t.workspaceUi.openDriveFolder}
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
    </div>
  );
}

function ReplacementPhotoPicker({
  onBusyChange,
  bookingId,
  round,
  originalImageId,
  saved,
  locked,
}: {
  bookingId: string;
  round: number;
  originalImageId: string;
  saved: boolean;
  locked: boolean;
  onBusyChange: (id: string, busy: boolean) => void;
}) {
  const t = useStrings();
  const client = useQueryClient();
  const [link, setLink] = useState('');
  const [editingDrive, setEditingDrive] = useState(false);
  const driveKey = env.VITE_GOOGLE_DRIVE_API_KEY;
  const transfer = useFileTransfer();
  const replace = useTask(async (photo: ReplacementUpload) => {
    onBusyChange(originalImageId, true);
    await transfer.run(async ({ signal, register }) => {
      if (!photo.file) {
        if (!photo.link || !driveKey) throw new Error(t.workspaceUi.driveEditError);
        photo.file = await downloadDriveEdit(photo.link, driveKey, signal).catch(() => {
          throw new Error(t.workspaceUi.driveEditError);
        });
      }
      photo.storagePath ??= (
        await upload(photo.file, 'gallery-previews', bookingId, round, { signal })
      ).storagePath;
      register();
      await post(
        `/v1/bookings/${bookingId}/gallery-images`,
        { storagePath: photo.storagePath, round, originalImageId },
        photo.submissionId,
      );
      await client.invalidateQueries({
        predicate: ({ queryKey }) => matchesWorkspace(queryKey[2], bookingId),
      });
      setLink('');
      setEditingDrive(false);
    });
    onBusyChange(originalImageId, false);
  });
  const retry = !locked && replace.isError && replace.variables;
  const status =
    transfer.stage === 'cancelled'
      ? t.statuses.cancelled
      : replace.isPending
        ? t.workspaceUi.replacingPhoto
        : replace.isSuccess || (replace.isIdle && saved)
          ? t.workspaceUi.replacementPhotoSaved
          : undefined;
  return (
    <div className="proofing-replacement-controls">
      <div className="proofing-replacement-actions">
        <FilePicker
          label={t.workspaceUi.replacePhoto}
          disabled={locked || replace.isPending}
          onFile={(file) => replace.mutate({ file, submissionId: crypto.randomUUID() })}
        />
        {driveKey && (
          <Action
            secondary
            disabled={locked || replace.isPending}
            onClick={() => setEditingDrive(true)}
          >
            {t.workspaceUi.driveEdit}
          </Action>
        )}
        <div role="status" className="muted">
          {status}
        </div>
        {transfer.stage === 'uploading' && (
          <>
            <progress aria-label={t.workspaceUi.replacingPhoto} />
            <Action secondary onClick={transfer.cancel}>
              {t.cancel}
            </Action>
          </>
        )}
        {retry && (
          <Action secondary onClick={() => replace.mutate(retry)}>
            {t.workspaceUi.retryPhotoUpload}
          </Action>
        )}
        {replace.isError && (
          <Action
            secondary
            onClick={() => {
              replace.reset();
              onBusyChange(originalImageId, false);
            }}
          >
            {t.workspaceUi.skipFailedPhotos}
          </Action>
        )}
      </div>
      {editingDrive && (
        <Modal
          title={t.workspaceUi.driveEdit}
          pending={replace.isPending}
          onClose={() => setEditingDrive(false)}
        >
          <Form
            onSubmit={() => {
              if (!locked && !replace.isPending && link.trim())
                replace.mutate({ link, submissionId: crypto.randomUUID() });
            }}
          >
            <Field label={t.workspaceUi.driveEditUrl} value={link} onChange={setLink} required />
            <Feedback error={replace.error} />
            <Action type="submit" pending={replace.isPending} disabled={locked || !link.trim()}>
              {t.workspaceUi.replacePhoto}
            </Action>
          </Form>
        </Modal>
      )}
      <Feedback error={replace.error} />
    </div>
  );
}

function ProofingPhoto({
  image,
  previousImage,
  onExpand,
  notes,
  previousNotes,
  editable,
  showFeedback,
  draft,
  onDraftChange,
  onAddPin,
  firstPinNumber,
  navigation,
}: {
  image: Image;
  previousImage?: Image;
  onExpand: () => void;
  notes: PhotoFeedback[];
  previousNotes: PhotoFeedback[];
  editable: boolean;
  showFeedback: boolean;
  draft: PhotoDraft;
  onDraftChange: (draft: PhotoDraft) => void;
  onAddPin: (point: { x: number; y: number }) => void;
  firstPinNumber: number;
  navigation?: ReactNode;
}) {
  const t = useStrings();
  const [activePin, setActivePin] = useState<number | null>(null);
  const [showMarks, setShowMarks] = useState(true);
  const [viewingPrevious, setViewingPrevious] = useState(false);
  const previousVersionButton = previousImage ? (
    <button
      type="button"
      className="photo-expand"
      title={t.workspaceUi.previousPhotoVersion}
      aria-label={t.workspaceUi.previousPhotoVersion}
      onClick={() => setViewingPrevious(true)}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        aria-hidden="true"
      >
        <path
          d="M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3 2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  ) : null;
  const notePanel = useRef<HTMLDivElement>(null);
  const focusPin = (index: number) => {
    setShowMarks(true);
    setActivePin(index);
    requestAnimationFrame(() => {
      notePanel.current
        ?.querySelector<HTMLTextAreaElement>('.proofing-marker-editor textarea')
        ?.focus({ preventScroll: true });
      const list = notePanel.current?.querySelector<HTMLElement>('.proofing-marker-list');
      const item = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (list && item) {
        const top = item.getBoundingClientRect().top - list.getBoundingClientRect().top;
        if (top < 0) list.scrollTop += top;
        else if (top + item.offsetHeight > list.clientHeight)
          list.scrollTop += top + item.offsetHeight - list.clientHeight;
      }
    });
  };
  const photo = (
    <FittedImage
      loading="lazy"
      src={image.url}
      alt={t.profileUi.photo}
      width={image.width}
      height={image.height}
    />
  );
  const pins = notes.filter((item) => item.x !== null && item.y !== null);
  const markerRows = [
    ...pins.map((pin) => ({ note: pin.note, key: pin.id, draftIndex: null as number | null })),
    ...draft.pins.map((pin, index) => ({
      note: pin.note,
      key: 'draft-' + index,
      draftIndex: index,
    })),
  ];
  const selectedIndex = markerRows.length ? Math.min(activePin ?? 0, markerRows.length - 1) : -1;
  const selectedMarker = markerRows[selectedIndex];
  const noteId = useId();
  const markers = (
    <>
      {pins.map((item, i) => (
        <span
          key={item.id}
          className={showFeedback ? 'proofing-pin proofing-pin-editable' : 'proofing-pin'}
          style={{ left: `${item.x! * 100}%`, top: `${item.y! * 100}%` }}
          data-active={(showFeedback && selectedIndex === i) || undefined}
          role={showFeedback ? 'button' : undefined}
          tabIndex={showFeedback ? 0 : undefined}
          aria-label={t.workspaceUi.markedPoint + ' ' + (firstPinNumber + i)}
          aria-pressed={showFeedback ? selectedIndex === i : undefined}
          onClick={showFeedback ? () => focusPin(i) : undefined}
          onKeyDown={
            showFeedback
              ? (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    focusPin(i);
                  }
                }
              : undefined
          }
        >
          {firstPinNumber + i}
        </span>
      ))}
      {editable
        ? draft.pins.map((pin, i) => (
            <span
              key={i}
              className="proofing-pin proofing-pin-editable"
              data-active={selectedIndex === pins.length + i || undefined}
              role="button"
              tabIndex={0}
              aria-label={t.workspaceUi.pinNote + ' ' + (firstPinNumber + pins.length + i)}
              aria-pressed={selectedIndex === pins.length + i}
              onClick={(event) => {
                event.stopPropagation();
                focusPin(pins.length + i);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  event.stopPropagation();
                  focusPin(pins.length + i);
                }
              }}
              style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` }}
            >
              {firstPinNumber + pins.length + i}
            </span>
          ))
        : null}
    </>
  );
  return (
    <div className={editable ? 'proofing-annotation-layout' : 'proofing-review-layout'}>
      {viewingPrevious && previousImage && (
        <PhotoViewer
          photos={[{ ...previousImage, caption: t.workspaceUi.previousPhotoVersion }]}
          index={0}
          zoomable
          onChange={() => {}}
          onClose={() => setViewingPrevious(false)}
        >
          <small>
            {t.workspaceUi.previousPhotoVersion} · {t.booking.round} {previousImage.proofRound ?? 1}
          </small>
        </PhotoViewer>
      )}
      <div className="proofing-frame">
        {editable ? (
          <>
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
                setActivePin(pins.length + draft.pins.length);
                onAddPin(point);
                requestAnimationFrame(() => focusPin(pins.length + draft.pins.length));
              }}
            >
              {photo}
            </button>
            {showMarks && markers}
            <div className="proofing-image-tools">
              <ExpandPhoto caption={t.profileUi.photo} onClick={onExpand} />
              <MarkerVisibilityButton
                visible={showMarks}
                onToggle={() => setShowMarks((v) => !v)}
              />
              {previousVersionButton}
            </div>
          </>
        ) : (
          <div className="proofing-static-photo">
            {photo}
            {showMarks && markers}
            <div className="proofing-image-tools">
              <ExpandPhoto caption={t.profileUi.photo} onClick={onExpand} />
              <MarkerVisibilityButton
                visible={showMarks}
                onToggle={() => setShowMarks((visible) => !visible)}
              />
              {previousVersionButton}
            </div>
          </div>
        )}
      </div>
      {navigation}
      <div
        ref={notePanel}
        className={
          showFeedback ? 'proofing-note-panel' : 'proofing-note-panel proofing-saved-notes'
        }
      >
        <h4 className="proofing-notes-title">{t.workspaceUi.photoNotes}</h4>
        {!showFeedback && !notes.length && !previousNotes.length && (
          <p className="muted">{t.workspaceUi.noPhotoNotes}</p>
        )}
        {previousNotes.length > 0 && (
          <details className="proofing-note-history">
            <summary>
              <span>{t.workspaceUi.previousNotes}</span>
              <span className="proofing-history-count">{previousNotes.length}</span>
            </summary>
            <ul>
              {previousNotes.map((note) => (
                <li key={note.id}>
                  <span className="proofing-history-round">
                    {t.booking.round} {note.round}
                  </span>
                  <p>{note.note}</p>
                </li>
              ))}
            </ul>
          </details>
        )}
        {(showFeedback ? notes.filter((note) => note.x === null) : notes).length ? (
          <ul>
            {(showFeedback ? notes.filter((note) => note.x === null) : notes).map((item) => (
              <li key={item.id}>
                <span className="proofing-saved-note-meta">
                  {t.booking.round} {item.round}
                  {item.x !== null && <b>#{firstPinNumber + pins.indexOf(item)}</b>}
                </span>
                <p>{item.note}</p>
              </li>
            ))}
          </ul>
        ) : null}
        {showFeedback ? (
          <div className="proofing-photo-feedback">
            <div className="proofing-marker-list" aria-label={t.workspaceUi.markedPoint}>
              {markerRows.map((row, index) => (
                <button
                  type="button"
                  key={row.key}
                  aria-pressed={selectedIndex === index}
                  onClick={() => focusPin(index)}
                >
                  <span className="proofing-marker-number">{firstPinNumber + index}</span>
                  <span className="proofing-marker-preview">
                    {row.note.trim() || t.workspaceUi.emptyMarkerNote}
                  </span>
                </button>
              ))}
              {!markerRows.length && <p className="muted">{t.workspaceUi.pinHint}</p>}
            </div>
            <div className="proofing-marker-editor">
              {selectedMarker ? (
                <>
                  <div className="proofing-marker-editor-heading">
                    <label htmlFor={noteId}>
                      {t.workspaceUi.markedPoint} #{firstPinNumber + selectedIndex}
                    </label>
                    {selectedMarker.draftIndex !== null && (
                      <button
                        type="button"
                        className="proofing-remove-pin"
                        onClick={() => {
                          const index = selectedMarker.draftIndex;
                          setActivePin(Math.max(0, selectedIndex - 1));
                          onDraftChange({
                            ...draft,
                            pins: draft.pins.filter((_, position) => position !== index),
                          });
                        }}
                      >
                        {t.workspaceUi.removePin}
                      </button>
                    )}
                  </div>
                  <textarea
                    id={noteId}
                    value={selectedMarker.note}
                    required={selectedMarker.draftIndex !== null}
                    readOnly={selectedMarker.draftIndex === null}
                    placeholder={t.workspaceUi.pinNote}
                    onChange={(event) => {
                      const index = selectedMarker.draftIndex;
                      if (index === null) return;
                      onDraftChange({
                        ...draft,
                        pins: draft.pins.map((pin, position) =>
                          position === index ? { ...pin, note: event.target.value } : pin,
                        ),
                      });
                    }}
                  />
                </>
              ) : (
                <p className="muted">{t.workspaceUi.selectMarkerHint}</p>
              )}
            </div>
            <div className="proofing-general-comment">
              <Area
                label={t.workspaceUi.generalPhotoComment}
                value={draft.general}
                onChange={(general) => onDraftChange({ ...draft, general })}
              />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
