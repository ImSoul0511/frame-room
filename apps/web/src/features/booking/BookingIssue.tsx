import { useState } from 'react';
import { Action, Area, Feedback, Form, Modal } from '../../components/ui';
import { post } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Workspace } from '../../lib/types';

export function BookingIssue({
  workspace: w,
  now,
  refresh,
}: {
  workspace: Workspace;
  now: number;
  refresh: () => void;
}) {
  const t = useStrings();
  const b = w.booking;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const send = useTask(async () => {
    await post('/v1/bookings/' + b.id + '/issues', { reason: reason.trim() });
    refresh();
    setOpen(false);
    setReason('');
  });
  const allowed =
    now >= Date.parse(b.scheduledStart) &&
    (['confirmed', 'in_progress', 'proofing'].includes(b.status) ||
      (b.status === 'delivered' && w.isClient));
  if (w.incident?.open) return <p role="status">{t.booking.issuePending}</p>;
  return (
    <>
      {w.incident?.decision && (
        <p>
          <strong>{t.booking.decision}</strong> {w.incident.decision}
        </p>
      )}
      {allowed && (
        <Action
          secondary
          onClick={() => {
            send.reset();
            setOpen(true);
          }}
        >
          {t.booking.reportIssue}
        </Action>
      )}
      {open && (
        <Modal
          title={t.booking.reportIssue}
          onClose={() => setOpen(false)}
          pending={send.isPending}
        >
          <Form onSubmit={() => send.mutate()}>
            <p>{b.status === 'delivered' ? t.booking.deliveryIssue : t.booking.issueHelp}</p>
            <Area label={t.booking.reason} value={reason} onChange={setReason} required />
            <Feedback error={send.error} />
            <Action
              type="submit"
              pending={send.isPending}
              disabled={!reason.trim() || reason.trim().length > 1000}
            >
              {t.booking.reportIssue}
            </Action>
          </Form>
        </Modal>
      )}
    </>
  );
}
