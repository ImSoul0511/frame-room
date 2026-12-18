import { useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Action, Area, Feedback, Form, Modal, QueryState } from '../components/ui';
import { dateTime, post } from '../lib/api';
import { useApi, useTask } from '../lib/hooks';
import { useLanguage, useStrings } from '../lib/i18n';

type Report = {
  id: string;
  targetType: 'portfolio' | 'portfolio_image' | 'review';
  reason: string;
  status: 'open' | 'resolved';
  outcome: 'actioned' | 'dismissed' | null;
  createdAt: string;
};
type ReportDetail = {
  report: Report & { description: string };
  target: {
    title?: string;
    caption?: string;
    comment?: string;
    description?: string;
    rating?: number;
  } | null;
  history: { id: string; action: string; reason: string; createdAt: string }[];
  imageUrl: string | null;
};
type Review = {
  id: string;
  rating: number;
  comment: string;
  moderationReason: string;
  reassessmentRequestedAt: string;
  history: (ReportDetail['history'][number] & {
    previousReview?: { rating: number; comment: string } | null;
  })[];
};

export function ModerationPage() {
  const t = useStrings();
  const { language } = useLanguage();
  const [current, setCurrent] = useState<string | null>(null);
  const [review, setReview] = useState<Review>();
  const trigger = useRef<HTMLElement | null>(null);
  const reports = useApi<Report[]>('/v1/admin/reports');
  const reviews = useApi<Review[]>('/v1/admin/review-reassessments');
  function closeDetail() {
    setCurrent(null);
    setReview(undefined);
    const previous = trigger.current;
    requestAnimationFrame(() => {
      if (previous?.isConnected) previous.focus();
      else document.getElementById('main')?.focus();
    });
  }
  return (
    <div className="admin-page">
      <h1>{t.admin.title}</h1>
      <div className="admin-content">
        <section className="admin-surface">
          <h2>{t.admin.reports}</h2>
          <QueryState
            query={reports}
            empty={reports.data?.length === 0}
            emptyMessage={t.admin.noReports}
          />
          {!!reports.data?.length && (
            <ul className="admin-records">
              {reports.data.map((report) => (
                <li key={report.id} className="admin-record admin-report-record">
                  <div className="admin-identity">
                    <strong>
                      {t.reportReasons[report.reason as keyof typeof t.reportReasons] ??
                        report.reason}
                    </strong>
                    <span className="admin-field-value">
                      {t.adminAuth.reportTypes[report.targetType] ?? report.targetType}
                    </span>
                  </div>
                  <div>
                    <span className="admin-field-label">{t.adminAuth.submitted}</span>
                    <time dateTime={report.createdAt}>{dateTime(report.createdAt, language)}</time>
                  </div>
                  <ReportStatus report={report} />
                  <Action
                    secondary
                    onClick={() => {
                      trigger.current = document.activeElement as HTMLElement | null;
                      setCurrent(report.id);
                    }}
                  >
                    {t.adminAuth.inspectReport}
                  </Action>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="admin-surface">
          <h2>{t.workspaceUi.reassessment}</h2>
          <QueryState
            query={reviews}
            empty={reviews.data?.length === 0}
            emptyMessage={t.admin.noReviews}
          />
          {!!reviews.data?.length && (
            <ul className="admin-records">
              {reviews.data.map((item) => (
                <li key={item.id} className="admin-record admin-review-record">
                  <div className="admin-identity">
                    <strong>{item.rating} / 5</strong>
                    <p className="admin-comment-summary">{item.comment}</p>
                  </div>
                  <div>
                    <span className="admin-field-label">{t.adminAuth.submitted}</span>
                    <time dateTime={item.reassessmentRequestedAt}>
                      {dateTime(item.reassessmentRequestedAt, language)}
                    </time>
                  </div>
                  <Action
                    secondary
                    onClick={() => {
                      trigger.current = document.activeElement as HTMLElement | null;
                      setReview(item);
                    }}
                  >
                    {t.adminAuth.inspectReview}
                  </Action>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {current && <ReportPanel key={current} id={current} onClose={closeDetail} />}
      {review && <ReviewPanel key={review.id} review={review} onClose={closeDetail} />}
    </div>
  );
}

function ReportStatus({ report }: { report: Report }) {
  const t = useStrings();
  return (
    <span
      className="admin-state"
      data-state={report.status === 'open' ? 'pending' : (report.outcome ?? 'resolved')}
    >
      {report.outcome
        ? t.workspaceUi[report.outcome]
        : report.status === 'open'
          ? t.workspaceUi.pending
          : t.admin.legacyResolved}
    </span>
  );
}

function ReportPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useStrings();
  const { canManage } = useOutletContext<{ canManage: boolean }>();
  const detail = useApi<ReportDetail>(`/v1/admin/reports/${id}`);
  const [reason, setReason] = useState('');
  const decide = useTask(async (decision: 'actioned' | 'dismissed' | 'deferred') =>
    post(`/v1/admin/reports/${id}/decisions`, { decision, reason }),
  );
  const { language } = useLanguage();
  if (!detail.data || detail.error)
    return (
      <Modal title={t.admin.detail} onClose={onClose} className="admin-detail">
        <QueryState query={detail} />
      </Modal>
    );
  const { report, target, history } = detail.data;
  return (
    <Modal
      title={t.admin.detail}
      onClose={onClose}
      className="admin-detail"
      closeDisabled={decide.isPending}
    >
      <dl className="admin-detail-meta">
        <div>
          <dt>{t.admin.reason}</dt>
          <dd>{t.reportReasons[report.reason as keyof typeof t.reportReasons] ?? report.reason}</dd>
        </div>
        <div>
          <dt>{t.adminAuth.contentType}</dt>
          <dd>{t.adminAuth.reportTypes[report.targetType] ?? report.targetType}</dd>
        </div>
        <div>
          <dt>{t.adminAuth.submitted}</dt>
          <dd>
            <time dateTime={report.createdAt}>{dateTime(report.createdAt, language)}</time>
          </dd>
        </div>
        <div>
          <dt>{t.adminAuth.status}</dt>
          <dd>
            <ReportStatus report={report} />
          </dd>
        </div>
      </dl>
      <section className="admin-detail-section">
        <h3>{t.adminAuth.content}</h3>
        {(target?.title || target?.caption) && (
          <p>
            <strong>{target.title || target.caption}</strong>
          </p>
        )}
        {detail.data.imageUrl ? (
          <img
            className="proofing-photo"
            src={detail.data.imageUrl}
            alt={target?.caption || t.profileUi.photo}
          />
        ) : null}
        {target ? <p>{target.comment || target.description}</p> : <p>{t.errors.not_found}</p>}
        {target?.rating ? <p>{target.rating} / 5</p> : null}
      </section>
      {report.description && (
        <section className="admin-detail-section">
          <h3>{t.adminAuth.reportNotes}</h3>
          <p>{report.description}</p>
        </section>
      )}
      <section className="admin-detail-section">
        <h3>{t.adminAuth.history}</h3>
        {history.length ? (
          <ul className="admin-history">
            {history.map((event) => (
              <li key={event.id}>
                {dateTime(event.createdAt)} ·{' '}
                {t.workspaceUi[event.action as keyof typeof t.workspaceUi] ?? event.action}
                <p>{event.reason}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{t.adminAuth.noHistory}</p>
        )}
      </section>
      {canManage && report.status === 'open' ? (
        <Form onSubmit={() => undefined}>
          <Area label={t.workspaceUi.decisionReason} value={reason} onChange={setReason} required />
          <div className="row wrap">
            <Action
              disabled={!reason.trim() || !target}
              pending={decide.isPending}
              onClick={() => decide.mutate('actioned')}
            >
              {t.workspaceUi.hide}
            </Action>
            <Action
              secondary
              disabled={!reason.trim()}
              pending={decide.isPending}
              onClick={() => decide.mutate('dismissed')}
            >
              {t.workspaceUi.dismiss}
            </Action>
            <Action
              secondary
              disabled={!reason.trim()}
              pending={decide.isPending}
              onClick={() => decide.mutate('deferred')}
            >
              {t.workspaceUi.defer}
            </Action>
          </div>
        </Form>
      ) : null}
      <Feedback error={decide.error} success={decide.isSuccess ? t.saved : null} />
    </Modal>
  );
}

function ReviewPanel({ review, onClose }: { review: Review; onClose: () => void }) {
  const t = useStrings();
  const { canManage } = useOutletContext<{ canManage: boolean }>();
  const [reason, setReason] = useState('');
  const decide = useTask(async (approve: boolean) =>
    post(`/v1/admin/review-reassessments/${review.id}/decisions`, { approve, reason }),
  );
  return (
    <Modal
      title={t.workspaceUi.reassessment}
      onClose={onClose}
      className="admin-detail"
      closeDisabled={decide.isPending}
    >
      <section className="admin-detail-section">
        <p>
          {review.rating} / 5 · {dateTime(review.reassessmentRequestedAt)}
        </p>
        <blockquote>{review.comment}</blockquote>
        <p>{review.moderationReason}</p>
      </section>
      <section className="admin-detail-section">
        <h3>{t.adminAuth.history}</h3>
        {review.history.length ? (
          <ul className="admin-history">
            {review.history.map((event) => (
              <li key={event.id}>
                {dateTime(event.createdAt)} ·{' '}
                {t.workspaceUi[event.action as keyof typeof t.workspaceUi] ?? event.action}
                {event.reason ? <p>{event.reason}</p> : null}
                {event.previousReview ? (
                  <p>
                    {event.previousReview.rating} / 5 · {event.previousReview.comment}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{t.adminAuth.noHistory}</p>
        )}
      </section>
      {canManage && (
        <>
          <Area label={t.workspaceUi.decisionReason} value={reason} onChange={setReason} required />
          <div className="row wrap">
            <Action
              disabled={!reason.trim()}
              pending={decide.isPending}
              onClick={() => decide.mutate(true, { onSuccess: onClose })}
            >
              {t.workspaceUi.restore}
            </Action>
            <Action
              secondary
              disabled={!reason.trim()}
              pending={decide.isPending}
              onClick={() => decide.mutate(false, { onSuccess: onClose })}
            >
              {t.workspaceUi.keepHidden}
            </Action>
          </div>
          <Feedback error={decide.error} />
        </>
      )}
    </Modal>
  );
}
