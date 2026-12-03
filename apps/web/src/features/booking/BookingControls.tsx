import { useState } from 'react';
import type { Booking } from '@frameroom/shared';
import type { Workspace } from '../../lib/types';
import { patch, post } from '../../lib/api';
import { useApi, useTask } from '../../lib/hooks';
import { isOptimisticId } from '../../lib/optimistic-cache';
import { useStrings } from '../../lib/i18n';
import { Action, Area, Feedback, Form, Modal, QueryState } from '../../components/ui';
export function BookingControls({
  workspace: w,
  photoDeliveryOnly = false,
  uploadsPending = false,
}: {
  workspace: Workspace;
  photoDeliveryOnly?: boolean;
  uploadsPending?: boolean;
}) {
  const t = useStrings();
  const b = w.booking;
  const [reason, setReason] = useState('');
  const [pendingDecision, setPendingDecision] = useState<'rejected' | 'cancelled' | null>(null);
  const latest = w.briefs[0];
  const accept = useTask(async () =>
    post(`/v1/bookings/${b.id}/accept`, { version: b.version, briefId: latest.id }),
  );
  const change = useTask(async (to: Booking['status']) =>
    post(`/v1/bookings/${b.id}/transitions`, { to, version: b.version, reason }),
  );
  const controls: { to: Booking['status']; label: string; allowed: boolean }[] = [
    { to: 'rejected', label: t.booking.reject, allowed: b.status === 'pending' && w.canManage },
    {
      to: 'cancelled',
      label: t.booking.cancel,
      allowed: b.status === 'pending' && w.isClient,
    },
    {
      to: 'in_progress',
      label: t.booking.begin,
      allowed: b.status === 'confirmed' && w.isProvider,
    },
    {
      to: 'proofing',
      label: t.booking.proofing,
      allowed: b.status === 'in_progress' && w.isProvider,
    },
    {
      to: 'delivered',
      label: t.booking.deliver,
      allowed:
        b.status === 'proofing' &&
        w.isProvider &&
        (!w.proofing.mode || w.gallery?.approvedRound === w.gallery?.round) &&
        w.deliveries.length > 0,
    },
    { to: 'completed', label: t.booking.complete, allowed: b.status === 'delivered' && w.isClient },
  ];
  const canConfirm =
    !photoDeliveryOnly &&
    b.status === 'pending' &&
    w.canManage &&
    latest?.clientApproved &&
    !isOptimisticId(latest.id) &&
    latest.status !== 'closed';
  return (
    <>
      <div className="row wrap booking-actions">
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
              (!photoDeliveryOnly || ['proofing', 'delivered', 'completed'].includes(c.to)),
          )
          .map((c) => (
            <Action
              key={c.to}
              secondary={c.to === 'rejected' || c.to === 'cancelled'}
              pending={change.isPending}
              disabled={
                photoDeliveryOnly && c.to === 'proofing' && (uploadsPending || !w.images.length)
              }
              onClick={() => {
                if (c.to === 'rejected' || c.to === 'cancelled') setPendingDecision(c.to);
                else change.mutate(c.to);
              }}
            >
              {c.label}
            </Action>
          ))}
        {!photoDeliveryOnly &&
        b.studioId &&
        w.canManage &&
        ['confirmed', 'in_progress'].includes(b.status) ? (
          <AssignmentForm workspace={w} mode="reassign" />
        ) : null}
        {b.studioId && w.canManage && ['in_progress', 'proofing'].includes(b.status) ? (
          <AssignmentForm workspace={w} mode="attendance" />
        ) : null}
        {!photoDeliveryOnly &&
        (w.isClient || w.canManage) &&
        ['confirmed', 'in_progress', 'proofing'].includes(b.status) ? (
          <CancellationForm workspace={w} />
        ) : null}
      </div>
      {pendingDecision ? (
        <Modal
          title={pendingDecision === 'rejected' ? t.booking.reject : t.booking.cancel}
          pending={change.isPending}
          onClose={() => setPendingDecision(null)}
        >
          <Form
            onSubmit={() =>
              change.mutate(pendingDecision, { onSuccess: () => setPendingDecision(null) })
            }
          >
            <Area label={t.booking.reason} value={reason} onChange={setReason} />
            <Feedback error={change.error} />
            <Action type="submit" pending={change.isPending} disabled={!reason.trim()}>
              {t.booking.agree}
            </Action>
          </Form>
        </Modal>
      ) : null}
      <Feedback error={change.error ?? accept.error} />
    </>
  );
}
function AssignmentForm({
  workspace: { booking: b, briefs },
  mode,
}: {
  workspace: Workspace;
  mode: 'confirm' | 'reassign' | 'attendance';
}) {
  const t = useStrings();
  const [selected, setSelected] = useState<string[] | null>(null);
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);
  const attendance = mode === 'attendance';
  const reassign = mode === 'reassign';
  const availability = attendance ? '?attendance=true' : mode === 'confirm' ? '?confirm=true' : '';
  const candidates = useApi<
    { id: string; displayName: string; isAvailable: boolean; isAssigned: boolean }[]
  >(`/v1/bookings/${b.id}/available-photographers${availability}`, open);
  const ids =
    selected ??
    (candidates.data ?? []).filter((person) => person.isAssigned).map((person) => person.id);
  const task = useTask(async () => {
    const path = `/v1/bookings/${b.id}`;
    const team = { photographerIds: ids, version: b.version };
    if (mode === 'confirm') await post(`${path}/accept`, { ...team, briefId: briefs[0].id });
    else if (attendance) await post(`${path}/attendance`, { photographerIds: ids });
    else await post(`${path}/team`, { ...team, reason });
    setOpen(false);
  });
  const label = attendance
    ? t.workspaceUi.finishAttendance
    : reassign
      ? t.workspaceUi.reassign
      : t.booking.confirm;
  return (
    <>
      <Action
        secondary={mode !== 'confirm'}
        onClick={() => {
          setSelected(null);
          setReason('');
          setOpen(true);
        }}
      >
        {label}
      </Action>
      {open ? (
        <Modal
          title={mode === 'confirm' ? t.booking.assignAndConfirm : label}
          pending={task.isPending}
          onClose={() => setOpen(false)}
        >
          <Form onSubmit={() => task.mutate()}>
            <QueryState query={candidates} empty={candidates.data?.length === 0} />
            <fieldset>
              <legend>{t.photographer}</legend>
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
                    <small>{t.booking.photographerBusy}</small>
                  )}
                </label>
              ))}
            </fieldset>
            {reassign && !attendance ? (
              <Area label={t.booking.reason} value={reason} onChange={setReason} />
            ) : null}
            <Feedback error={task.error} />
            <Action
              type="submit"
              pending={task.isPending}
              disabled={!ids.length || ids.length > 20 || (reassign && !reason.trim())}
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
              <Area label={t.booking.reason} value={reason} onChange={setReason} />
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
