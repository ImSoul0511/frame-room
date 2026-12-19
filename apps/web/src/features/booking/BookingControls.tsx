import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { proofingStage, type Booking } from '@frameroom/shared';
import type { Workspace } from '../../lib/types';
import { patch, post } from '../../lib/api';
import { useApi, useTask } from '../../lib/hooks';
import { isOptimisticId } from '../../lib/optimistic-cache';
import { useStrings } from '../../lib/i18n';
import { matchesWorkspace } from './use-booking-workspace';
import { Action, Area, Feedback, Form, Modal, QueryState } from '../../components/ui';
import { BookingTimeRange } from './BookingTimeRange';
export function BookingControls({
  workspace: w,
  photoDeliveryOnly = false,
  hidePhotoActions = false,
  uploadsPending = false,
  sentInvitation = false,
  now,
}: {
  workspace: Workspace;
  photoDeliveryOnly?: boolean;
  hidePhotoActions?: boolean;
  uploadsPending?: boolean;
  sentInvitation?: boolean;
  now: number;
}) {
  const t = useStrings();
  const b = w.booking;
  const beforeShoot = now < Date.parse(b.scheduledStart);
  const hasPreviews =
    Boolean(w.images?.length) ||
    w.driveSources?.some((source) => source.round === w.gallery?.round);
  const [reason, setReason] = useState('');
  const [params, setParams] = useSearchParams();
  const [decision, setDecision] = useState<'rejected' | 'cancelled' | null>(null);
  const pendingDecision =
    sentInvitation && params.get('invitation') === 'withdraw' ? 'cancelled' : decision;
  const cancelLabel = sentInvitation ? t.booking.withdrawInvitation : t.booking.cancel;
  const closeDecision = () => {
    setDecision(null);
    if (sentInvitation) {
      const next = new URLSearchParams(params);
      next.delete('invitation');
      setParams(next, { replace: true });
    }
  };
  const latest = w.briefs[0];
  const accept = useTask(async () =>
    post(`/v1/bookings/${b.id}/accept`, { version: b.version, briefId: latest.id }),
  );
  const change = useTask(async (to: Booking['status']) =>
    post(`/v1/bookings/${b.id}/transitions`, { to, version: b.version, reason }),
  );
  const controls: { to: Booking['status']; label: string; allowed: boolean }[] = [
    {
      to: 'rejected',
      label: t.booking.reject,
      allowed: beforeShoot && b.status === 'pending' && w.canManage,
    },
    {
      to: 'cancelled',
      label: cancelLabel,
      allowed: beforeShoot && b.status === 'pending' && w.isClient,
    },
    {
      to: 'in_progress',
      label: t.workspaceUi.confirmShootCompleted,
      allowed: !beforeShoot && b.status === 'confirmed' && w.isProvider,
    },
    {
      to: 'proofing',
      label: t.booking.proofing,
      allowed:
        b.status === 'in_progress' &&
        w.isProvider &&
        (!b.studioId || w.canManage || !!w.attendanceConfirmed),
    },
    {
      to: 'delivered',
      label: t.booking.deliver,
      allowed:
        b.status === 'proofing' &&
        w.isProvider &&
        !!w.gallery &&
        proofingStage(w.proofing, w.gallery) === 'preparingDelivery' &&
        w.deliveries.some((file) => !isOptimisticId(file.id)),
    },
    { to: 'completed', label: t.booking.complete, allowed: b.status === 'delivered' && w.isClient },
  ];
  const isPhotoAction = (status: Booking['status']) =>
    ['proofing', 'delivered', 'completed'].includes(status);
  const canConfirm =
    !photoDeliveryOnly &&
    beforeShoot &&
    b.status === 'pending' &&
    w.canManage &&
    latest?.clientApproved &&
    !isOptimisticId(latest.id) &&
    latest.status !== 'closed';
  return (
    <>
      <div
        className={`row wrap booking-actions${photoDeliveryOnly ? ' booking-actions-photo' : ''}`}
      >
        {sentInvitation && beforeShoot && (
          <Action
            onClick={() => setParams({ booking: b.id, invitation: 'edit' }, { replace: true })}
          >
            {t.booking.editInvitation}
          </Action>
        )}
        {canConfirm && b.studioId ? (
          <AssignmentForm key={latest.id} workspace={w} mode="confirm" />
        ) : canConfirm ? (
          <Action pending={accept.isPending} onClick={() => accept.mutate()}>
            {t.booking.confirm}
          </Action>
        ) : null}
        {controls
          .filter(
            (c) =>
              c.allowed &&
              (!photoDeliveryOnly || isPhotoAction(c.to)) &&
              (!hidePhotoActions || !isPhotoAction(c.to)),
          )
          .map((c) =>
            c.to === 'proofing' && b.studioId && w.canManage ? (
              <AssignmentForm
                key={c.to}
                workspace={w}
                mode="attendance"
                actionLabel={c.label}
                actionDisabled={uploadsPending || !hasPreviews || change.isPending}
                onRecorded={() => change.mutateAsync('proofing')}
              />
            ) : (
              <Action
                key={c.to}
                secondary={c.to === 'rejected' || c.to === 'cancelled'}
                pending={change.isPending}
                disabled={
                  (c.to === 'proofing' && (uploadsPending || !hasPreviews)) ||
                  (c.to === 'delivered' && uploadsPending)
                }
                onClick={() => {
                  if (c.to === 'rejected' || c.to === 'cancelled') setDecision(c.to);
                  else change.mutate(c.to);
                }}
              >
                {c.label}
              </Action>
            ),
          )}
        {b.studioId &&
          b.status === 'in_progress' &&
          w.isProvider &&
          !w.canManage &&
          !w.attendanceConfirmed &&
          photoDeliveryOnly && <p role="status">{t.errors.attendance_required}</p>}
        {!photoDeliveryOnly &&
          b.studioId &&
          w.canManage &&
          ['in_progress', 'proofing'].includes(b.status) && (
            <AssignmentForm workspace={w} mode="attendance" />
          )}
        {!photoDeliveryOnly &&
        b.studioId &&
        w.canManage &&
        ['confirmed', 'in_progress'].includes(b.status) ? (
          <AssignmentForm workspace={w} mode="reassign" />
        ) : null}
        {!photoDeliveryOnly &&
        beforeShoot &&
        (w.isClient || w.canManage) &&
        b.status === 'confirmed' ? (
          <CancellationForm workspace={w} />
        ) : null}
      </div>
      {pendingDecision && beforeShoot ? (
        <Modal
          title={pendingDecision === 'rejected' ? t.booking.reject : cancelLabel}
          pending={change.isPending}
          onClose={closeDecision}
        >
          <Form onSubmit={() => change.mutate(pendingDecision, { onSuccess: closeDecision })}>
            <Area label={t.booking.reason} value={reason} onChange={setReason} required />
            <Feedback error={change.error} />
            <Action type="submit" pending={change.isPending} disabled={!reason.trim()}>
              {sentInvitation ? t.booking.withdrawInvitation : t.booking.agree}
            </Action>
          </Form>
        </Modal>
      ) : null}
      <Feedback error={change.error ?? accept.error} />
    </>
  );
}
function AssignmentForm({
  workspace: { booking: b, briefs, resources: reserved },
  mode,
  actionLabel,
  actionDisabled,
  onRecorded,
}: {
  workspace: Workspace;
  mode: 'confirm' | 'reassign' | 'attendance';
  actionLabel?: string;
  actionDisabled?: boolean;
  onRecorded?: () => Promise<unknown>;
}) {
  const t = useStrings();
  const [selected, setSelected] = useState<string[] | null>(null);
  const [version, setVersion] = useState(b.version);
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);
  const attendance = mode === 'attendance';
  const reassign = mode === 'reassign';
  const queryClient = useQueryClient();
  const [resourceIds, setResourceIds] = useState<string[]>([]);
  const resources = useApi<
    { id: string; name: string; type: 'room' | 'equipment'; isAvailable: boolean }[]
  >(`/v1/bookings/${b.id}/available-resources`, open && !attendance);
  const availability = attendance ? '?attendance=true' : mode === 'confirm' ? '?confirm=true' : '';
  const candidates = useApi<
    {
      id: string;
      displayName: string;
      isAvailable: boolean;
      isAssigned: boolean;
      conflicts?: { start: string; end: string }[];
    }[]
  >(`/v1/bookings/${b.id}/available-photographers${availability}`, open);
  const ids =
    selected ??
    (candidates.data ?? []).filter((person) => person.isAssigned).map((person) => person.id);
  const task = useTask(
    async () => {
      const path = `/v1/bookings/${b.id}`;
      const team = { photographerIds: ids, version };
      if (mode === 'confirm')
        await post(`${path}/accept`, { ...team, resourceIds, briefId: briefs[0].id });
      else if (attendance) {
        await post(`${path}/attendance`, { photographerIds: ids });
        await onRecorded?.();
      } else await post(`${path}/team`, { ...team, resourceIds, reason });
      await queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          matchesWorkspace(queryKey[2], b.id) ||
          queryKey[2] === '/v1/bookings' ||
          String(queryKey[2]).startsWith('/v1/bookings?studioId=') ||
          String(queryKey[2]).startsWith(`/v1/studios/${b.studioId}/schedule`),
      });
      setOpen(false);
    },
    {
      onError: () => {
        void candidates.refetch();
        if (!attendance) void resources.refetch();
      },
    },
  );
  const scope = mode === 'confirm' ? briefs[0]?.content?.requirements : undefined;
  const label = attendance
    ? t.workspaceUi.finishAttendance
    : reassign
      ? t.workspaceUi.reassign
      : t.booking.confirm;
  return (
    <>
      <Action
        secondary={mode !== 'confirm' && !onRecorded}
        disabled={actionDisabled}
        onClick={() => {
          setSelected(null);
          setVersion(b.version);
          task.reset();
          setResourceIds(reassign ? (reserved ?? []).map((r) => r.resourceId) : []);
          setReason('');
          setOpen(true);
        }}
      >
        {actionLabel ?? label}
      </Action>
      {open ? (
        <Modal
          title={mode === 'confirm' ? t.booking.assignAndConfirm : label}
          pending={task.isPending}
          onClose={() => setOpen(false)}
        >
          <Form onSubmit={() => task.mutate()}>
            {!attendance ? (
              <BookingTimeRange
                start={scope?.scheduledStart ?? b.scheduledStart}
                end={scope?.scheduledEnd ?? b.scheduledEnd}
              />
            ) : null}
            <QueryState query={candidates} empty={candidates.data?.length === 0} />
            <fieldset className="booking-assignment">
              <legend>
                {t.photographer}
                <span className="required-marker" aria-hidden="true">
                  {' '}
                  *
                </span>
              </legend>
              {candidates.isSuccess &&
                ids
                  .filter((id) => !candidates.data.some((p) => p.id === id))
                  .map((id) => (
                    <label className="checkbox-row" key={id}>
                      <input
                        type="checkbox"
                        checked
                        onChange={() => setSelected(ids.filter((person) => person !== id))}
                      />
                      {t.booking.photographerBusy}
                    </label>
                  ))}
              {candidates.data?.map((candidate) => (
                <label className="checkbox-row" key={candidate.id}>
                  <input
                    type="checkbox"
                    checked={ids.includes(candidate.id)}
                    disabled={!attendance && !candidate.isAvailable && !ids.includes(candidate.id)}
                    onChange={(event) =>
                      setSelected(
                        event.target.checked
                          ? [...ids, candidate.id]
                          : ids.filter((id) => id !== candidate.id),
                      )
                    }
                  />
                  {candidate.displayName}
                  {attendance || candidate.isAvailable ? null : (
                    <small>
                      {t.booking.photographerBusy}
                      {candidate.conflicts?.map((slot) => (
                        <BookingTimeRange key={slot.start} start={slot.start} end={slot.end} />
                      ))}
                    </small>
                  )}
                </label>
              ))}
            </fieldset>
            {!attendance && (
              <fieldset className="booking-assignment">
                <legend>{t.studio.resources}</legend>
                {resources.isSuccess &&
                  resourceIds
                    .filter((id) => !resources.data.some((r) => r.id === id))
                    .map((id) => (
                      <label className="checkbox-row" key={id}>
                        <input
                          type="checkbox"
                          checked
                          onChange={() =>
                            setResourceIds(resourceIds.filter((resource) => resource !== id))
                          }
                        />
                        {reserved?.find((r) => r.resourceId === id)?.name} ·{' '}
                        {t.booking.photographerBusy}
                      </label>
                    ))}
                <QueryState query={resources} />
                {resources.data?.length === 0 && <small>{t.workspaceUi.noResources}</small>}
                {resources.data?.map((resource) => (
                  <label key={resource.id} className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={resourceIds.includes(resource.id)}
                      disabled={!resource.isAvailable && !resourceIds.includes(resource.id)}
                      onChange={(event) =>
                        setResourceIds(
                          event.target.checked
                            ? [...resourceIds, resource.id]
                            : resourceIds.filter((id) => id !== resource.id),
                        )
                      }
                    />
                    {resource.name} · {t.studio[resource.type]}{' '}
                    {!resource.isAvailable && <small>{t.booking.photographerBusy}</small>}
                  </label>
                ))}
              </fieldset>
            )}
            {reassign && !attendance ? (
              <Area label={t.booking.reason} value={reason} onChange={setReason} required />
            ) : null}
            <Feedback error={task.error} />
            <Action
              type="submit"
              pending={task.isPending}
              disabled={
                !ids.length ||
                ids.length > 20 ||
                !candidates.isSuccess ||
                candidates.isFetching ||
                ids.some(
                  (id) =>
                    !candidates.data.some((p) => p.id === id && (attendance || p.isAvailable)),
                ) ||
                resourceIds.length > 20 ||
                (!attendance &&
                  (!resources.isSuccess ||
                    resources.isFetching ||
                    resourceIds.some(
                      (id) => !resources.data.some((r) => r.id === id && r.isAvailable),
                    ))) ||
                (reassign && !reason.trim())
              }
            >
              {label}
            </Action>
          </Form>
        </Modal>
      ) : null}
    </>
  );
}

function CancellationForm({ workspace: w }: { workspace: Workspace }) {
  const t = useStrings();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const path = `/v1/bookings/${w.booking.id}/cancellation`;
  const submit = useTask(async () => {
    await post(path, { reason });
    setOpen(false);
    setReason('');
  });
  const respond = useTask(async (accept: boolean) => {
    await patch(path, { accept });
    setOpen(false);
  });
  const label = w.cancellation ? t.booking.viewCancellation : t.workspaceUi.cancel;
  return (
    <>
      <Action secondary onClick={() => setOpen(true)}>
        {label}
      </Action>
      {open ? (
        <Modal
          title={label}
          pending={submit.isPending || respond.isPending}
          onClose={() => setOpen(false)}
        >
          {w.cancellation ? (
            <>
              <p>{w.cancellation.reason}</p>
              {w.cancellation.isClientProposal === w.isClient ? (
                <p>{t.workspaceUi.counterparty}</p>
              ) : (
                <div className="row wrap">
                  <Action pending={respond.isPending} onClick={() => respond.mutate(true)}>
                    {t.workspaceUi['cancel-agree']}
                  </Action>
                  <Action
                    secondary
                    pending={respond.isPending}
                    onClick={() => respond.mutate(false)}
                  >
                    {t.workspaceUi['cancel-decline']}
                  </Action>
                </div>
              )}
            </>
          ) : (
            <Form onSubmit={() => submit.mutate()}>
              <Area label={t.booking.reason} value={reason} onChange={setReason} required />
              <Action type="submit" pending={submit.isPending} disabled={!reason.trim()}>
                {t.workspaceUi.cancel}
              </Action>
            </Form>
          )}
          <Feedback error={submit.error ?? respond.error} />
        </Modal>
      ) : null}
    </>
  );
}
