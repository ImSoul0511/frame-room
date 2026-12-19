import { useState } from 'react';
import type { BookingCompletion, Booking } from '@frameroom/shared';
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
  const [issuePage, setIssuePage] = useState(1);
  const issues = useApi<{
    items: (BookingCompletion & {
      bookingId: string;
      byClient: boolean;
      reason: string;
      createdAt: string;
      status: Booking['status'];
      scheduledStart: string;
    })[];
    hasNext: boolean;
  }>(`/v1/admin/booking-issues?page=${issuePage}`, canManage, 30000);
  const [review, setReview] = useState<NonNullable<typeof issues.data>['items'][number] | null>(
    null,
  );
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

  const resolve = useTask(async (cancel: boolean) => {
    if (!review) return;
    await patch('/v1/admin/bookings/' + review.bookingId + '/issue', {
      issueId: review.id,
      version: review.version,
      reason: reason.trim(),
      cancel,
    });
    setReview(null);
    void issues.refetch();
    void list.refetch();
  });
  return (
    <div className="admin-page">
      <h1>{t.admin.completions}</h1>
      {canManage && (
        <section className="admin-surface">
          <h2>{t.booking.issueQueue}</h2>
          <QueryState
            query={issues}
            empty={issues.data?.items.length === 0}
            emptyMessage={t.booking.noIssues}
          />
          <ul className="admin-records">
            {issues.data?.items.map((i) => (
              <li className="admin-record" key={i.id}>
                <div className="admin-identity">
                  <strong>
                    {i.serviceName} · {t.statuses[i.status]}
                  </strong>
                  <span className="admin-field-value">{i.bookingId}</span>
                  <p>
                    {t.booking.start} · {dateTime(i.scheduledStart)}
                  </p>
                  <p>
                    {i.byClient ? t.client : t.booking.providerSide} · {dateTime(i.createdAt)}
                  </p>
                  <p className="admin-field-value">{i.reason}</p>
                  {i.status === 'delivered' && <CompletionStatus booking={i} />}
                </div>
                <div className="admin-actions">
                  {i.status === 'delivered' && (i.completionHoldAt || i.completionDueAt) && (
                    <Action
                      secondary
                      onClick={() => {
                        change.reset();
                        setReason('');
                        setSelected({ ...i, id: i.bookingId });
                      }}
                    >
                      {i.completionHoldAt ? t.workspaceUi.releaseHold : t.booking.placeHold}
                    </Action>
                  )}
                  <Action
                    onClick={() => {
                      resolve.reset();
                      setReason('');
                      setReview(i);
                    }}
                  >
                    {t.booking.handleIssue}
                  </Action>
                </div>
              </li>
            ))}
          </ul>
          {(issuePage > 1 || issues.data?.hasNext) && (
            <div className="admin-actions">
              <Action
                secondary
                disabled={issuePage === 1}
                onClick={() => setIssuePage(issuePage - 1)}
              >
                {t.booking.previousPage}
              </Action>
              <Action
                secondary
                disabled={!issues.data?.hasNext}
                onClick={() => setIssuePage(issuePage + 1)}
              >
                {t.booking.nextPage}
              </Action>
            </div>
          )}
        </section>
      )}
      {canManage && review && (
        <Modal
          title={t.booking.handleIssue}
          pending={resolve.isPending}
          onClose={() => setReview(null)}
        >
          <p>
            {review.serviceName} · {t.statuses[review.status]}
          </p>
          <p>{review.reason}</p>
          <p>{t.booking.decisionHelp}</p>
          <Area label={t.booking.decision} value={reason} onChange={setReason} required />
          <Feedback error={resolve.error} />
          <div className="admin-actions">
            <Action
              disabled={!reason.trim() || reason.trim().length > 1000}
              pending={resolve.isPending}
              onClick={() => resolve.mutate(false)}
            >
              {t.booking.resolveIssue}
            </Action>
            {['confirmed', 'in_progress', 'proofing'].includes(review.status) && (
              <Action
                secondary
                disabled={!reason.trim() || reason.trim().length > 1000}
                pending={resolve.isPending}
                onClick={() => {
                  if (window.confirm(t.booking.cancelWarning)) resolve.mutate(true);
                }}
              >
                {t.booking.cancel}
              </Action>
            )}
          </div>
        </Modal>
      )}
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
                  void issues.refetch();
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
