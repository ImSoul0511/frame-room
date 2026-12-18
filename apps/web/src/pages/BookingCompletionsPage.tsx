import { useState } from 'react';
import type { BookingCompletion } from '@frameroom/shared';
import { useOutletContext } from 'react-router-dom';
import { Action, Area, Feedback, Form, Modal, QueryState } from '../components/ui';
import { CompletionStatus } from '../features/booking/CompletionStatus';
import { dateTime, patch } from '../lib/api';
import { useApi, useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';

type QueueEntry = BookingCompletion & {
  interventions?:
    { id: string; event: 'held' | 'resumed'; occurredAt: string; reason: string }[] | null;
};
export function BookingCompletionsPage() {
  const t = useStrings();
  const { canManage } = useOutletContext<{ canManage: boolean }>();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<BookingCompletion | null>(null);
  const [reason, setReason] = useState('');
  const list = useApi<{ items: QueueEntry[]; hasNext: boolean }>(
    `/v1/admin/booking-completions?page=${page}`,
    true,
    30000,
  );
  const change = useTask(async (booking: BookingCompletion) =>
    patch(`/v1/admin/bookings/${booking.id}/completion-hold`, {
      hold: !booking.completionHoldAt,
      version: booking.version,
      reason: reason.trim(),
    }),
  );

  return (
    <div className="admin-page">
      <h1>{t.admin.completions}</h1>
      <section className="admin-surface">
        <p>{t.adminAuth.monitoring}</p>
        <QueryState
          query={list}
          empty={list.data?.items.length === 0}
          emptyMessage={t.admin.noCompletions}
        />
        <ul className="admin-records">
          {list.data?.items.map((booking) => (
            <li className="admin-record admin-booking-record" key={booking.id}>
              <div className="admin-identity">
                <h2>{booking.serviceName}</h2>
                <span className="admin-field-value">{booking.id}</span>
              </div>
              <div className="admin-booking-state" data-hold={Boolean(booking.completionHoldAt)}>
                <CompletionStatus booking={booking} />
                {canManage && !!booking.interventions?.length && (
                  <details>
                    <summary>{t.adminAuth.history}</summary>
                    <ol className="admin-history">
                      {booking.interventions.map((item) => (
                        <li key={item.id}>
                          <strong>{t.adminAuth[item.event]}</strong>{' '}
                          <time dateTime={item.occurredAt}>{dateTime(item.occurredAt)}</time>
                          <p>{item.reason}</p>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </div>
              {canManage && (
                <Action
                  secondary
                  onClick={() => {
                    change.reset();
                    setReason('');
                    setSelected(booking);
                  }}
                >
                  {booking.completionHoldAt ? t.workspaceUi.releaseHold : t.booking.placeHold}
                </Action>
              )}
            </li>
          ))}
        </ul>
        {page > 1 || list.data?.hasNext ? (
          <div className="admin-actions">
            <Action secondary disabled={page === 1} onClick={() => setPage(page - 1)}>
              {t.booking.previousPage}
            </Action>
            <Action secondary disabled={!list.data?.hasNext} onClick={() => setPage(page + 1)}>
              {t.booking.nextPage}
            </Action>
          </div>
        ) : null}
      </section>
      {canManage && selected ? (
        <Modal
          className="admin-detail"
          title={selected.completionHoldAt ? t.workspaceUi.releaseHold : t.booking.placeHold}
          onClose={() => {
            if (!change.isPending) setSelected(null);
          }}
        >
          <Form
            onSubmit={() =>
              change.mutate(selected, {
                onSuccess: () => {
                  setSelected(null);
                  void list.refetch();
                },
              })
            }
          >
            <Area label={t.booking.reason} value={reason} onChange={setReason} required />
            <Feedback error={change.error} />
            <Action
              type="submit"
              pending={change.isPending}
              disabled={!reason.trim() || reason.trim().length > 1000}
            >
              {selected.completionHoldAt ? t.workspaceUi.releaseHold : t.booking.placeHold}
            </Action>
          </Form>
        </Modal>
      ) : null}
    </div>
  );
}
