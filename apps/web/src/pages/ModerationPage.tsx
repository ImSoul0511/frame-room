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
  targetId?: string;
  awaitingVerification?: boolean;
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
  const [status, setStatus] = useState('all');
  const [targetType, setTargetType] = useState('all');
  const [reportReason, setReportReason] = useState('all');
  const [search, setSearch] = useState('');
  const trigger = useRef<HTMLElement | null>(null);
  const reports = useApi<Report[]>('/v1/admin/reports');
  const reviews = useApi<Review[]>('/v1/admin/review-reassessments');
  const filteredReports = reports.data?.filter(
    (report) =>
      (status === 'all' ||
        report.status === status ||
        (status === 'deferred' && report.status === 'open' && report.awaitingVerification)) &&
      (targetType === 'all' || report.targetType === targetType) &&
      (reportReason === 'all' || report.reason === reportReason) &&
      `${report.id} ${report.targetId ?? ''} ${report.reason} ${t.reportReasons[report.reason as keyof typeof t.reportReasons] ?? ''}`
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  );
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
          {reports.data && (
            <div className="report-summary">
              <small>{t.adminAuth.recentReports}</small>
              <dl>
                {[
                  [t.workspaceUi.pending, reports.data.filter((r) => r.status === 'open').length],
                  [
                    t.adminAuth.verify,
                    reports.data.filter((r) => r.status === 'open' && r.awaitingVerification)
                      .length,
                  ],
                  [
                    t.admin.legacyResolved,
                    reports.data.filter((r) => r.status === 'resolved').length,
                  ],
                ].map(([label, count]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{count}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          <div className="admin-report-filters">
            <label>
              {t.adminAuth.status}
              <select value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="all">{t.all}</option>
                <option value="open">{t.workspaceUi.pending}</option>
                <option value="deferred">{t.adminAuth.verify}</option>
                <option value="resolved">{t.admin.legacyResolved}</option>
              </select>
            </label>
            <label>
              {t.adminAuth.contentType}
              <select value={targetType} onChange={(event) => setTargetType(event.target.value)}>
                <option value="all">{t.all}</option>
                {(['portfolio', 'portfolio_image', 'review'] as const).map((type) => (
                  <option key={type} value={type}>
                    {t.adminAuth.reportTypes[type]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t.admin.reason}
              <select
                value={reportReason}
                onChange={(event) => setReportReason(event.target.value)}
              >
                <option value="all">{t.all}</option>
                {[...new Set(reports.data?.map((report) => report.reason) ?? [])].map((reason) => (
                  <option key={reason} value={reason}>
                    {t.reportReasons[reason as keyof typeof t.reportReasons] ?? reason}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t.explore.search}
              <input value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
          </div>
          <QueryState
            query={reports}
            empty={reports.data?.length === 0}
            emptyMessage={t.admin.noReports}
          />
          {!!reports.data?.length && !filteredReports?.length && (
            <p>{t.adminAuth.noMatchingReports}</p>
          )}
          {!!filteredReports?.length && (
            <ul className="admin-records">
              {filteredReports.map((report) => (
                <li key={report.id} className="admin-record admin-report-record">
                  <div className="admin-identity">
                    <strong>
                      {t.reportReasons[report.reason as keyof typeof t.reportReasons] ??
                        report.reason}
                    </strong>
                    <span className="admin-field-value">
                      {t.adminAuth.reportTypes[report.targetType] ?? report.targetType}
                    </span>
                    {report.targetId && (
                      <small title={report.targetId}>#{report.targetId.slice(-8)}</small>
                    )}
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
          ? report.awaitingVerification
            ? t.adminAuth.verify
            : t.workspaceUi.pending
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
      <div className="report-workspace">
        <div className="report-preview">
          <section className="admin-detail-section">
            <h3>{t.adminAuth.content}</h3>
            {report.targetId && <small>{report.targetId}</small>}
            {(target?.title || target?.caption) && <p>{target.title || target.caption}</p>}
            {detail.data.imageUrl ? (
              <a
                className="report-image"
                href={detail.data.imageUrl}
                target="_blank"
                rel="noreferrer"
              >
                <img
                  className="proofing-photo"
                  src={detail.data.imageUrl}
                  alt={target?.caption || t.profileUi.photo}
                />
              </a>
            ) : null}
            {target ? <p>{target.comment || target.description}</p> : <p>{t.errors.not_found}</p>}
            {target?.rating ? <p>{target.rating} / 5</p> : null}
          </section>
        </div>
        <div className="report-review">
          <dl className="admin-detail-meta">
            <div>
              <dt>{t.admin.reason}</dt>
              <dd>
                {t.reportReasons[report.reason as keyof typeof t.reportReasons] ?? report.reason}
              </dd>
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
          {report.description && (
            <section className="admin-detail-section">
              <h3>{t.adminAuth.reportNotes}</h3>
              <p>{report.description}</p>
            </section>
          )}
          {canManage && report.status === 'open' ? (
            <Form onSubmit={() => undefined}>
              <Area
                label={t.workspaceUi.decisionReason}
                value={reason}
                onChange={setReason}
                required
              />
              <div className="row wrap report-actions">
                <Action
                  disabled={!reason.trim() || !target}
                  pending={decide.isPending}
                  onClick={() => {
                    if (window.confirm(t.adminAuth.confirmHide)) decide.mutate('actioned');
                  }}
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
        </div>
        <section className="admin-detail-section decision-history">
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
      </div>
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
