import {
  driveFolderId,
  isValidSelectionCount,
  proofingStage,
  type selectionInputSchema,
} from '@frameroom/shared';
import { z } from 'zod';
import { useAuth } from '../../lib/auth';
import { readDraft, readTabDraft, writeDraft, writeTabDraft } from '../../lib/tab-draft';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Image, PhotoFeedback, Workspace } from '../../lib/types';
import { api, isServiceUnavailable, post, upload } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { FittedImage } from '../../components/FittedImage';
import { ExpandPhoto, PhotoViewer } from '../../components/PhotoViewer';
import { Action, Area, Feedback, Field, FilePicker, Provenance } from '../../components/ui';
import { env } from '../../lib/env';
import { downloadDriveEdit } from './drive-previews';
import { retouchPhotos } from './retouch';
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
  onOpenDelivery,
}: {
  workspace: Workspace;
  onUploadBusyChange?: (busy: boolean) => void;
  onOpenDelivery?: () => void;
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
      onOpenDelivery={onOpenDelivery}
    />
  );
}
function GalleryEditor({
  draftKey,
  choose,
  workspace: w,
  onUploadBusyChange,
  onOpenDelivery,
}: {
  draftKey: string;
  choose: ReturnType<typeof useTask<z.input<typeof selectionInputSchema>>>;
  workspace: Workspace;
  onUploadBusyChange?: (busy: boolean) => void;
  onOpenDelivery?: () => void;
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
  // Older proofs have no original ID. Keep those reviewable without guessing a match by name.
  const visibleImages = retouch
    ? [
        ...retouch,
        ...w.images.filter(
          (image) => round > 1 && image.proofRound === round && !image.originalImageId,
        ),
      ]
    : w.images.filter((image) => !image.proofRound || image.proofRound <= round);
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
  const reviewIds = new Set(editablePhotos.map((image) => image.id));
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
  const directApproval = !allowPick && !hasFeedback;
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
  const reviewPhotos = allowPick
    ? visibleImages.filter((photo) => chosen.has(photo.id))
    : reviewing
      ? editablePhotos
      : visibleImages;
  const candidates = annotationStep
    ? reviewPhotos
    : selectedOnly && submitted
      ? visibleImages.filter((photo) => chosen.has(photo.originalImageId ?? photo.id))
      : visibleImages;
  const availableGroups = previewGroups(candidates);
  const activeGroup = availableGroups.get(groupFilter);
  const annotationPhotos = activeGroup ?? reviewPhotos;
  const currentAnnotationIndex = Math.min(
    annotationIndex,
    Math.max(0, annotationPhotos.length - 1),
  );
  const displayedPhotos = annotationStep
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
  const groupKey = visibleImages.find((photo) => photo.id === comparisonKey)?.similarityGroupKey;
  const expandedGroup = viewerGroup ? groups.get(viewerGroup) : undefined;
  const viewerPhotos = annotationStep ? annotationPhotos : (expandedGroup ?? displayedPhotos);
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
  }, [currentAnnotationIndex, annotationStep, groupFilter]);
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
  const picking = allowPick && !annotationStep;
  const reviewTitle = allowPick ? t.workspaceUi.annotateSelectedPhotos : t.workspaceUi.reviewProof;
  const roundHasNotes =
    w.photoFeedback.some((note) => note.round === round) ||
    w.roundNotes?.some((note) => note.round === round);
  const submissionReceipt =
    reviewing || albumMode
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
  return (
    <>
      <div className="section-header booking-gallery-heading">
        <h2>{picking ? t.workspaceUi.choosePreviewPhotos : t.booking.gallery}</h2>
        {w.gallery ? (
          <span className="booking-gallery-round">
            {t.booking.round} {w.gallery.round}
          </span>
        ) : null}
        {picking && (
          <p aria-live="polite" className="proofing-count">
            {t.workspaceUi.selectionHint} {selectedCount}/{w.proofing.quota}
          </p>
        )}
      </div>
      {canUpload && retouch && retouch.length > 0 && <p>{t.workspaceUi.replacePhotoHint}</p>}
      {canUpload ? (
        <PreviewSources
          driveOnly={Boolean(retouch)}
          bookingId={b.id}
          round={round}
          sources={currentSources}
          onBusyChange={setSourcesBusy}
          disabled={publish.isPending || publish.isSuccess}
        />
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
      {preparing && w.isClient && <p role="status">{t.workspaceUi.waitingForProof}</p>}
      {preparing && canUpload && (
        <div className="proofing-publish">
          <p>{t.workspaceUi.publishHint}</p>
          <Action
            pending={publish.isPending}
            disabled={uploadBlocked || publish.isSuccess || (!hasRoundImages && !currentDrive)}
            onClick={() => publish.mutate()}
          >
            {t.workspaceUi.publishProof}
          </Action>
        </div>
      )}
      {w.isProvider &&
        round > 1 &&
        w.proofing.mode &&
        w.gallery?.status === 'open_for_selection' && (
          <p role="status">{t.workspaceUi.publishedProof}</p>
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
      {grouping && editablePhotos.length > 1 ? (
        <p className="muted" role="status">
          {t.workspaceUi.groupingPending}
        </p>
      ) : null}
      {w.gallery?.groupingStatus === 'failed' && editablePhotos.length > 1 ? (
        <div className="row wrap" role="status">
          <p>{t.workspaceUi.groupingFailed}</p>
          {w.isProvider ? (
            <Action secondary pending={retryGroups.isPending} onClick={() => retryGroups.mutate()}>
              {t.workspaceUi.retryGrouping}
            </Action>
          ) : null}
        </div>
      ) : null}
      {!groups.size && editablePhotos.length > 1 && w.gallery?.groupingStatus === 'ready' && (
        <small className="muted">{t.workspaceUi.noGroups}</small>
      )}
      {canOrganize && !grouping && (
        <PhotoGroups
          bookingId={b.id}
          round={round}
          photos={w.images.filter((photo) => (photo.proofRound ?? 1) === round)}
        />
      )}
      {submitted && w.isProvider && !roundHasNotes && (reviewing || albumMode) && (
        <p>{t.workspaceUi.noNewNotes}</p>
      )}
      {submitted && w.isClient && (
        <p className="muted" role="status" ref={receipt} tabIndex={-1}>
          {choose.isPending
            ? t.messaging.sending
            : stage === 'revisionRequested'
              ? revision.waiting
              : submissionReceipt}
        </p>
      )}
      {submitted && !choose.isPending && (
        <>
          {w.isClient && stage === 'preparingDelivery' && (
            <p role="status">{t.workspaceUi.waitingForDelivery}</p>
          )}
          {w.isProvider && stage === 'revisionRequested' && (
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
            {w.isProvider && stage === 'revisionRequested' && (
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
        </>
      )}
      {onOpenDelivery && (
        <Action onClick={onOpenDelivery}>
          {submitted ? t.workspaceUi.openDelivery : t.booking.delivery}
        </Action>
      )}
      {canSelect && needsPreview ? (
        <p role="status">{t.workspaceUi.waitingForProof}</p>
      ) : annotationStep ? (
        <div className="proofing-stage-heading">
          <h3>{allowPick && !annotationPhotos.length ? t.site.reviewPhotos : reviewTitle}</h3>
          <p className="muted">
            {annotationPhotos.length ? t.workspaceUi.pinHint : t.site.reviewHint}
          </p>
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
        <p role="status" className="muted">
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
      {availableGroups.size > 0 && (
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
          photos={viewerPhotos}
          index={viewerIndex}
          onClose={() => {
            setViewerId(undefined);
            setViewerGroup(undefined);
          }}
          onChange={(index) => {
            setViewerId(viewerPhotos[index].id);
            if (annotationStep) setAnnotationIndex(index);
          }}
        >
          {viewed.similarityGroupKey && groupNumbers.has(viewed.similarityGroupKey) && (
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
      {compared && compared.length > 1 ? (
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
      {annotationStep && annotationPhotos.length > 1 ? (
        <nav className="proofing-photo-nav" aria-label={reviewTitle}>
          <div className="proofing-filmstrip" ref={strip}>
            {annotationPhotos.map((photo, index) => (
              <button
                key={photo.id}
                type="button"
                aria-current={index === currentAnnotationIndex ? 'true' : undefined}
                onClick={() => setAnnotationIndex(index)}
                aria-label={`${index + 1}. ${photo.caption}`}
              >
                <PreviewThumbnail photo={photo} decorative />
                <span>
                  {index + 1}
                  {drafts[photo.id]?.general.trim() || drafts[photo.id]?.pins.length ? ' ✓' : ''}
                </span>
              </button>
            ))}
          </div>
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
          <figure
            key={i.originalImageId ?? i.id}
            className={!picking && !annotationStep ? 'proofing-retouch-card' : undefined}
            style={
              i.width && i.height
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
                  aria-label={`${chosen.has(i.id) ? t.workspaceUi.unselectPhoto : t.workspaceUi.selectPhoto}: ${i.caption || i.id}`}
                  aria-pressed={chosen.has(i.id)}
                  disabled={!canPick(i.id)}
                  onClick={() => changeSelection(i.id, !chosen.has(i.id))}
                >
                  <PreviewThumbnail photo={i} />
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
                  caption={i.caption}
                  onClick={() => {
                    setViewerGroup(compact ? (i.similarityGroupKey ?? undefined) : undefined);
                    setViewerId(i.id);
                  }}
                />
              </div>
            ) : (
              <figcaption className="proofing-photo-caption">
                <strong>
                  {annotationStep ? currentAnnotationIndex + 1 : index + 1}.{' '}
                  {i.caption || t.booking.gallery}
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
                onExpand={() => setViewerId(i.id)}
                notes={w.photoFeedback.filter((item) => item.imageId === i.id)}
                previousNotes={w.photoFeedback.filter(
                  (item) =>
                    item.imageId !== i.id &&
                    originalById.get(item.imageId) === (i.originalImageId ?? i.id) &&
                    item.round < round,
                )}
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
            {picking ? (
              <figcaption className="proofing-photo-caption">
                <strong title={i.caption}>
                  {(compact ? visibleImages.indexOf(i) : index) + 1}.{' '}
                  {i.caption || t.booking.gallery}
                </strong>
              </figcaption>
            ) : null}
            {i.similarityGroupKey && (groups.get(i.similarityGroupKey)?.length ?? 0) > 1 ? (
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
            !retouch &&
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
                disabled={
                  publish.isPending ||
                  publish.isSuccess ||
                  (remove.isPending && remove.variables === i.id)
                }
                onClick={() => {
                  if (
                    window.confirm(
                      t.workspaceUi.deletePhoto + ' · ' + (i.caption || index + 1) + '?',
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
        <>
          <p className="muted">{t.workspaceUi.feedbackHint}</p>
          <Area
            label={t.workspaceUi.albumFeedback}
            value={albumNote}
            onChange={setAlbumNote}
            error={albumNote.trim().length > 2000 ? t.site.noteLimit : undefined}
          />
        </>
      )}
      {canSelect ? (
        <>
          <Feedback error={choose.error} />
          {excluded.length > 0 && (
            <p role="status">
              {t.site.excludedNotes} ·{' '}
              {excluded
                .map((image) => image.caption || visibleImages.indexOf(image) + 1)
                .join(', ')}
            </p>
          )}
          {(invalidNotes.length > 0 || checkDuplicates) && (
            <div role="alert" className="notice error">
              {checkDuplicates && t.site.duplicateCheck}
              {invalidNotes.map(([id]) => {
                const position = reviewPhotos.findIndex((image) => image.id === id);
                return (
                  <button
                    className="text-button"
                    type="button"
                    key={id}
                    onClick={() => {
                      setStep('annotate');
                      setGroupFilter('');
                      setAnnotationIndex(position);
                      requestAnimationFrame(() =>
                        document
                          .querySelector<HTMLElement>('.proofing-note-panel textarea')
                          ?.focus(),
                      );
                    }}
                  >
                    {t.site.fixPhoto} {position + 1} · {reviewPhotos[position]?.caption}
                  </button>
                );
              })}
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
                {annotationPhotos.length ? t.workspaceUi.continueToAnnotation : t.site.reviewPhotos}
              </Action>
            )}
            {annotationStep && canSubmit && validFeedback && !checkDuplicates && (
              <Action pending={choose.isPending} onClick={submit}>
                {allowPick
                  ? t.workspaceUi.sendSelectionFeedback
                  : directApproval
                    ? t.workspaceUi.approveProof
                    : t.workspaceUi.sendFeedback}
              </Action>
            )}
          </div>
        </>
      ) : null}
    </>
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
  const driveKey = env.VITE_GOOGLE_DRIVE_API_KEY;
  const replace = useTask(async (photo: ReplacementUpload) => {
    onBusyChange(originalImageId, true);
    if (!photo.file) {
      if (!photo.link || !driveKey) throw new Error(t.workspaceUi.driveEditError);
      photo.file = await downloadDriveEdit(photo.link, driveKey).catch(() => {
        throw new Error(t.workspaceUi.driveEditError);
      });
    }
    photo.storagePath ??= (
      await upload(photo.file, 'gallery-previews', bookingId, round)
    ).storagePath;
    await post(
      `/v1/bookings/${bookingId}/gallery-images`,
      { storagePath: photo.storagePath, round, originalImageId },
      photo.submissionId,
    );
    await client.invalidateQueries({
      predicate: ({ queryKey }) => matchesWorkspace(queryKey[2], bookingId),
    });
    setLink('');
    onBusyChange(originalImageId, false);
  });
  const retry = !locked && isServiceUnavailable(replace.error) && replace.variables;
  const status = replace.isPending
    ? t.workspaceUi.replacingPhoto
    : replace.isSuccess || (replace.isIdle && saved)
      ? t.workspaceUi.replacementPhotoSaved
      : undefined;
  return (
    <div className="proofing-replacement-controls">
      {driveKey && (
        <details>
          <summary>{t.workspaceUi.driveEdit}</summary>
          <Field label={t.workspaceUi.driveEditUrl} value={link} onChange={setLink} required />
          <Action
            secondary
            disabled={locked || replace.isPending || !link.trim()}
            onClick={() => replace.mutate({ link, submissionId: crypto.randomUUID() })}
          >
            {t.workspaceUi.replacePhoto}
          </Action>
        </details>
      )}
      <div className="proofing-replacement-actions">
        <FilePicker
          label={t.workspaceUi.replacePhoto}
          disabled={locked || replace.isPending}
          onFile={(file) => replace.mutate({ file, submissionId: crypto.randomUUID() })}
        />
        <div role="status" className="muted">
          {status}
        </div>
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
      <Feedback error={replace.error} />
    </div>
  );
}

function ProofingPhoto({
  image,
  onExpand,
  notes,
  previousNotes,
  editable,
  showFeedback,
  draft,
  onDraftChange,
  onAddPin,
  firstPinNumber,
}: {
  image: Image;
  onExpand: () => void;
  notes: PhotoFeedback[];
  previousNotes: PhotoFeedback[];
  editable: boolean;
  showFeedback: boolean;
  draft: PhotoDraft;
  onDraftChange: (draft: PhotoDraft) => void;
  onAddPin: (point: { x: number; y: number }) => void;
  firstPinNumber: number;
}) {
  const t = useStrings();
  const photo = (
    <FittedImage
      loading="lazy"
      src={image.url}
      alt={image.caption || t.booking.gallery}
      width={image.width}
      height={image.height}
    />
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
                onAddPin(point);
              }}
            >
              {photo}
              {markers}
            </button>
            <ExpandPhoto caption={image.caption} onClick={onExpand} />
          </>
        ) : (
          <div className="proofing-static-photo">
            {photo}
            {markers}
            <ExpandPhoto caption={image.caption} onClick={onExpand} />
          </div>
        )}
      </div>
      {notes.length || showFeedback || previousNotes.length ? (
        <div className={showFeedback ? 'proofing-note-panel' : undefined}>
          {previousNotes.length > 0 && (
            <details className="proofing-note-history">
              <summary>
                {t.workspaceUi.previousNotes} ({previousNotes.length})
              </summary>
              <ul>
                {previousNotes.map((note) => (
                  <li key={note.id}>
                    {t.booking.round} {note.round} · {note.note}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {notes.length ? (
            <ul>
              {notes.map((item) => (
                <li key={item.id}>
                  {t.booking.round} {item.round} ·{' '}
                  {item.x === null ? '' : `${firstPinNumber + pins.indexOf(item)}. `}
                  {item.note}
                </li>
              ))}
            </ul>
          ) : null}
          {showFeedback ? (
            <div className="proofing-photo-feedback">
              {draft.pins.map((pin, index) => (
                <div className="proofing-draft-pin" key={index}>
                  <Area
                    label={`${firstPinNumber + pins.length + index}. ${t.workspaceUi.pinNote}`}
                    value={pin.note}
                    required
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
