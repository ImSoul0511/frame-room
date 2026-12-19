import { BookingIssue } from '../features/booking/BookingIssue';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  bookingDeliveryDeadlines,
  bookingStatusSchema,
  canStageDelivery,
  deliveryTermsSchema,
  type Booking,
} from '@frameroom/shared';
import type { Workspace } from '../lib/types';
import { useAuth } from '../lib/auth';
import { isOptimisticId } from '../lib/optimistic-cache';
import { useApi, useTask } from '../lib/hooks';
import { useLanguage, useStrings } from '../lib/i18n';
import { api, currency, dateTime, patch, post, upload } from '../lib/api';
import { matchesWorkspace } from '../features/booking/use-booking-workspace';
import { InlineImage } from '../components/InlineImage';
import { PhotoViewer } from '../components/PhotoViewer';
import { uploadDelivery, type DeliveryUpload } from '../features/booking/deliveryUpload';
import { useFileTransfer } from '../features/booking/use-file-transfer';
import { PortfolioSamples } from '../features/booking/PortfolioSamples';
import { DeliveryArchive } from '../features/booking/DeliveryArchive';
import {
  Action,
  Area,
  Feedback,
  FilePicker,
  Form,
  Modal,
  PageHeading,
  QueryState,
  Status,
  Select,
} from '../components/ui';
import { BriefEditor } from '../features/projects/BriefEditor';
import { BookingControls } from '../features/booking/BookingControls';
import { GalleryPanel } from '../features/booking/GalleryPanel';
import { retouchPhotos } from '../features/booking/retouch';
import { PreviewThumbnail } from '../features/booking/PhotoGroups';
import { PreviewSources } from '../features/booking/PreviewSources';
import { CompletionStatus } from '../features/booking/CompletionStatus';
import { BookingCalendar } from '../features/booking/BookingCalendar';
import { BookingTimeRange } from '../features/booking/BookingTimeRange';
import { bookingStatusLabel, workspaceProofingStage } from '../features/booking/booking-status';
import { BookingProgress } from '../features/booking/BookingProgress';
import {
  compareShootTimes,
  listedBookings,
  SHOOT_TIME_ZONE,
} from '../features/booking/booking-schedule';
import { projectMessagesUrl } from '../features/messaging/inbox-data';
import { useBookingClock } from '../features/booking/use-booking-clock';
import { useBookingWorkspace } from '../features/booking/use-booking-workspace';
import { briefDiff } from '../features/booking/brief-diff';
import { ProjectOverview } from '../features/projects/ProjectOverview';
import { ProjectAgreementFacts } from '../features/projects/ProjectAgreementFacts';
import '../features/booking/booking-detail.css';
import '../features/projects/project-workspace.css';

export function BookingsPage({
  studio,
  requests = false,
}: {
  studio?: import('../lib/types').Studio;
  requests?: boolean;
}) {
  const t = useStrings();
  const { session } = useAuth();
  const path = studio
    ? `/v1/bookings?studioId=${studio.id}${requests ? '&studioStatus=pending' : ''}`
    : '/v1/bookings';
  const list = useApi<Booking[]>(path, true, 30000);
  const [status, setStatus] = useState('');
  const prefix = studio ? `/studio/${studio.id}` : '';
  const records = (list.data ?? []).filter(
    (item) => !studio || (item.studioId === studio.id && item.clientId !== session?.user.id),
  );
  const bookings = requests
    ? records.filter((b) => b.status === 'pending').sort(compareShootTimes)
    : status
      ? records.filter((b) => b.status === status).sort(compareShootTimes)
      : listedBookings(records);
  return (
    <>
      <PageHeading
        title={requests ? t.studio.requests : t.workspaceUi.bookings}
        subtitle={requests ? undefined : t.design.calendarDescription}
      />
      {!requests &&
        (studio ? (
          <BookingCalendar studioId={studio.id} readOnly={studio.role !== 'manager'} />
        ) : list.isSuccess ? (
          <BookingCalendar bookings={bookings} />
        ) : null)}
      {!requests && (
        <div className="booking-status-filter">
          <Select label={t.site.bookingStatus} value={status} onChange={setStatus}>
            <option value="">{t.site.activeBookings}</option>
            {bookingStatusSchema.options.map((value) => (
              <option value={value} key={value}>
                {t.statuses[value]}
              </option>
            ))}
          </Select>
        </div>
      )}
      <QueryState
        query={list}
        empty={bookings.length === 0}
        emptyMessage={requests ? t.studio.noRequests : t.booking.empty}
      />
      <ol className="booking-list">
        {bookings.map((b) => (
          <li key={b.id} className="booking-list-item">
            <Link
              to={`${prefix}/bookings/${b.id}`}
              className="booking-card"
              aria-disabled={isOptimisticId(b.id)}
              tabIndex={isOptimisticId(b.id) ? -1 : undefined}
            >
              <div className="booking-details">
                <h2>{b.serviceName}</h2>
                <Status
                  status={b.status}
                  label={bookingStatusLabel(t, b, b.clientId === session?.user.id)}
                />
                <span>{b.studioName ?? (b.studioId ? t.nav.studio : t.messaging.personal)}</span>
                <span>{b.clientName ? `${t.client}: ${b.clientName}` : t.client}</span>
                <BookingTimeRange start={b.scheduledStart} end={b.scheduledEnd} />
              </div>
              <span className="text-button">{t.design.viewBooking}</span>
            </Link>
            {b.clientId === session?.user.id &&
            b.status === 'pending' &&
            Date.parse(b.scheduledStart) > list.dataUpdatedAt &&
            !isOptimisticId(b.id) ? (
              <Link
                className="text-button booking-change-time"
                to={`${prefix}/bookings/${b.id}?change-time=1`}
              >
                {t.workspaceUi.proposeShootTime}
              </Link>
            ) : null}
          </li>
        ))}
      </ol>
    </>
  );
}
export function BookingPage() {
  const { id = '' } = useParams();
  return <BookingDetails key={id} id={id} />;
}

export function BookingDetails({
  id,
  inProject = false,
  photosOnly = false,
}: {
  id: string;
  inProject?: boolean;
  photosOnly?: boolean;
}) {
  const t = useStrings();
  const { language } = useLanguage();
  const [params, setParams] = useSearchParams();
  const tab =
    !inProject && ['gallery', 'delivery'].includes(params.get('tab') ?? '')
      ? params.get('tab')
      : 'brief';
  const setTab = (value: string) => {
    const next = new URLSearchParams(params);
    next.set('tab', value);
    setParams(next);
  };
  const briefOnly = !photosOnly && tab === 'brief';
  const { studioId } = useParams();
  const data = useBookingWorkspace(id, briefOnly, 30_000);
  const grouping =
    !briefOnly && ['pending', 'running'].includes(data.data?.gallery?.groupingStatus ?? '');
  const job = useApi<{ status: string | null }>(
    `/v1/bookings/${id}/grouping-status`,
    grouping,
    4000,
  );
  const refresh = data.refetch;
  useEffect(() => {
    if (
      grouping &&
      job.dataUpdatedAt > data.dataUpdatedAt &&
      job.data &&
      !['pending', 'running'].includes(job.data.status ?? '')
    ) {
      void refresh();
    }
  }, [grouping, job.data, job.dataUpdatedAt, data.dataUpdatedAt, refresh]);
  const [uploadingPreviews, setUploadingPreviews] = useState(false);
  const now = useBookingClock(data.data?.booking.scheduledStart);
  if (!data.data || data.isError) return <QueryState query={data} />;
  const w = data.data;
  const b = w.booking;
  if (studioId && (b.studioId !== studioId || w.isClient || !w.isProvider))
    return <p role="alert">{t.errors.not_found}</p>;
  const canProof = ['in_progress', 'proofing', 'delivered', 'completed'].includes(b.status);
  const stage = workspaceProofingStage(w);
  const statusLabel = bookingStatusLabel(t, { status: b.status, proofingStage: stage }, w.isClient);
  const canUpload = w.isProvider && stage && canStageDelivery(stage);
  const showDelivery = canUpload || ['delivered', 'completed'].includes(b.status);
  const delivery = showDelivery ? (
    <DeliveryPanel
      key={`${w.gallery?.round}:${w.review?.reassessmentRequestedAt ?? w.review?.isHidden}`}
      workspace={w}
      now={now}
    />
  ) : null;
  const terms = deliveryTermsSchema.safeParse(b.serviceSnapshot).data;
  const deadlines =
    terms && Object.values(terms).some((value) => value !== undefined)
      ? bookingDeliveryDeadlines(Date.parse(b.scheduledEnd), terms)
      : w.briefs?.find((brief) => brief.version === b.agreedBriefVersion)?.content.requirements;
  const deadlineRows = [
    [t.workspaceUi.previewDue, deadlines?.previewDueAt, w.previewSentAt],
    [t.workspaceUi.selectionDue, deadlines?.selectionDueAt],
    [t.workspaceUi.highlightsDue, deadlines?.highlightsDueAt],
    [t.workspaceUi.deliveryDue, deadlines?.deliveryDueAt, w.finalSentAt],
  ];
  const photoDeadlines = deadlineRows.some(([, value]) => value) ? (
    <dl className="booking-facts booking-photo-deadlines">
      {deadlineRows.map(
        ([label, value, submitted]) =>
          value && (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <time dateTime={value}>{dateTime(value, undefined, SHOOT_TIME_ZONE)}</time>
                {submitted && (
                  <div>
                    <small>
                      {Date.parse(submitted) > Date.parse(value)
                        ? t.workspaceUi.submittedLate
                        : t.workspaceUi.submittedOnTime}{' '}
                      · {dateTime(submitted, undefined, SHOOT_TIME_ZONE)}
                    </small>
                  </div>
                )}
              </dd>
            </div>
          ),
      )}
    </dl>
  ) : null;
  const viewingDelivery = photosOnly || tab === 'delivery';
  const deliveryUrl = inProject
    ? '?tab=photos' + (params.has('booking') ? '&booking=' + b.id : '')
    : '?tab=delivery';
  const completion = b.status === 'delivered' && (
    <section className="progress-action booking-completion" aria-label={t.booking.complete}>
      <div className="completion-info">
        {w.isClient && <strong role="status">{t.workspaceUi.reviewDelivery}</strong>}
        <CompletionStatus booking={b} />
      </div>
      {viewingDelivery ? (
        w.isClient && <BookingControls workspace={w} now={now} photoDeliveryOnly />
      ) : (
        <Link className={w.isClient ? 'button-link dark' : 'button-link'} to={deliveryUrl}>
          {w.isClient ? t.workspaceUi.reviewToComplete : t.workspaceUi.viewDelivery}
        </Link>
      )}
    </section>
  );
  if (photosOnly) {
    return (
      <div className="booking-detail">
        {!inProject && (stage || showDelivery) && <Status status={b.status} label={statusLabel} />}
        {completion}
        <BookingIssue key={b.id} workspace={w} now={now} refresh={() => void data.refetch()} />
        {photoDeadlines}
        {delivery}
        {['delivered', 'completed'].includes(b.status) ? null : canProof &&
          (w.gallery || w.isProvider) ? (
          <div className="booking-gallery-tab">
            <GalleryPanel
              key={w.gallery?.round}
              workspace={w}
              onUploadBusyChange={setUploadingPreviews}
            />
          </div>
        ) : (
          <p className="empty-state">{t.workspaceUi.photosWaiting}</p>
        )}
        {b.status === 'in_progress' && w.isProvider ? (
          <BookingControls
            key={b.version}
            workspace={w}
            now={now}
            photoDeliveryOnly
            uploadsPending={uploadingPreviews}
          />
        ) : null}
      </div>
    );
  }
  const tabs = (['brief', 'gallery', 'delivery'] as const).filter(
    (key) => key === 'brief' || (!inProject && (key === 'gallery' ? canProof : showDelivery)),
  );
  const selected = tabs.find((key) => key === tab) ?? 'brief';
  const sentInvitation = inProject && w.isClient && b.status === 'pending';
  const note =
    b.note && !w.briefs.some((i) => i.content.requirements?.notes === b.note) ? b.note : null;
  const pendingText = b.studioId ? t.booking.waitingForStudio : t.booking.waitingForPhotographer;
  const photoLink = briefOnly && canProof && b.status !== 'delivered' && (
    <Link
      className="button-link"
      to={inProject || b.status === 'completed' ? deliveryUrl : '?tab=gallery'}
    >
      {t.workspaceUi.projectPhotos}
    </Link>
  );
  const locale = language === 'vi' ? 'vi-VN' : 'en-GB';
  const formatDate = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: SHOOT_TIME_ZONE,
  });
  const formatTime = new Intl.DateTimeFormat(locale, {
    timeStyle: 'short',
    hourCycle: 'h23',
    timeZone: SHOOT_TIME_ZONE,
  });
  return (
    <div className="booking-detail">
      <section className="panel booking-summary">
        {!inProject ? (
          <nav className="row wrap booking-project-links" aria-label={t.booking.project}>
            <Link
              to={
                (studioId
                  ? `/studio/${studioId}/projects/${b.projectId}`
                  : `/projects/${b.projectId}`) +
                '?booking=' +
                b.id
              }
            >
              {w.project.title}
            </Link>
            <span className="booking-requester">
              {w.studioName ?? (b.studioId ? t.nav.studio : t.messaging.personal)}
            </span>
            {w.room ? (
              <Link
                to={
                  studioId
                    ? projectMessagesUrl(b.projectId, studioId, b.id)
                    : '/messages?room=' + w.room.id
                }
              >
                {t.project.messages}
              </Link>
            ) : null}
          </nav>
        ) : null}
        {sentInvitation && <span className="eyebrow">{t.booking.sentInvitations}</span>}
        <header className="booking-section-heading">
          {inProject ? (
            <>
              <h2>{t.workspaceUi.projectOverview}</h2>
              {photoLink}
            </>
          ) : (
            <>
              <div>
                <h1>{b.serviceName}</h1>
              </div>
              <Status status={b.status} label={statusLabel} />
            </>
          )}
        </header>
        {inProject && (
          <p className="muted">
            {b.serviceName}
            {w.studioName
              ? ` · ${w.studioName}`
              : w.photographers?.length
                ? ` · ${w.photographers.map((person) => person.displayName).join(', ')}`
                : ''}
          </p>
        )}
        {!inProject && photoLink ? <div className="row wrap">{photoLink}</div> : null}
        {inProject ? (
          <ProjectOverview workspace={w} />
        ) : (
          <>
            <dl className="booking-facts booking-key-facts">
              {Boolean(w.photographers?.length) && (
                <div>
                  <dt>{t.photographer}</dt>
                  <dd>{w.photographers?.map((p) => p.displayName).join(', ')}</dd>
                </div>
              )}
              {Boolean(w.resources?.length) && (
                <div>
                  <dt>{t.studio.resources}</dt>
                  <dd>{w.resources.map((r) => r.name).join(', ')}</dd>
                </div>
              )}
              {(['start', 'end'] as const).map((endpoint) => {
                const value = endpoint === 'start' ? b.scheduledStart : b.scheduledEnd;
                const date = new Date(value);
                return (
                  <div key={endpoint}>
                    <dt>{t.booking[endpoint]}</dt>
                    <dd>
                      <time className="booking-date-time" dateTime={value}>
                        <span>{formatTime.format(date)}</span>
                        <span>{formatDate.format(date)}</span>
                      </time>
                    </dd>
                  </div>
                );
              })}
              <div>
                <dt>{t.booking.price}</dt>
                <dd>{currency(b.totalPrice)}</dd>
              </div>
            </dl>
          </>
        )}
        {b.status === 'pending' &&
        w.isClient &&
        w.briefs[0]?.clientApproved &&
        w.briefs[0].status !== 'closed' ? (
          <p className="muted">{pendingText}</p>
        ) : null}
        {note ? (
          <p className="project-description">
            <strong>{t.workspaceUi.notes}</strong> {note}
          </p>
        ) : null}
        {b.status === 'confirmed' && w.isProvider && (
          <p className="muted">{t.workspaceUi.submissionWait}</p>
        )}
        <BookingControls
          key={b.version}
          workspace={w}
          now={now}
          hidePhotoActions
          sentInvitation={sentInvitation}
        />
        <BookingIssue key={b.id} workspace={w} now={now} refresh={() => void data.refetch()} />
      </section>
      {!inProject && <BookingProgress workspace={w} now={now} />}
      {completion}
      {!inProject ? photoDeadlines : null}
      {tabs.length > 1 ? (
        <div className="tabs" role="tablist" aria-label={t.project.booking}>
          {tabs.map((k) => (
            <button
              role="tab"
              key={k}
              id={`booking-tab-${k}`}
              aria-controls="booking-tab-content"
              aria-selected={selected === k}
              onClick={() => setTab(k)}
            >
              {t.booking[k]}
            </button>
          ))}
        </div>
      ) : null}
      <div
        id="booking-tab-content"
        className="booking-tab-content"
        role={tabs.length > 1 ? 'tabpanel' : undefined}
        aria-labelledby={tabs.length > 1 ? `booking-tab-${selected}` : undefined}
      >
        {selected === 'brief' ? (
          <BriefPanel
            workspace={w}
            beforeShoot={now < Date.parse(b.scheduledStart)}
            sentInvitation={sentInvitation}
            inProject={inProject}
          />
        ) : null}
        {selected === 'gallery' && (w.gallery || w.isProvider) ? (
          <div className="booking-gallery-tab" hidden={selected !== 'gallery'}>
            <GalleryPanel
              key={w.gallery?.round}
              workspace={w}
              onUploadBusyChange={setUploadingPreviews}
            />
            {b.status === 'in_progress' && w.isProvider ? (
              <BookingControls
                workspace={w}
                now={now}
                photoDeliveryOnly
                uploadsPending={uploadingPreviews}
              />
            ) : null}
          </div>
        ) : null}
        {selected === 'gallery' && !w.gallery && !w.isProvider ? (
          <p className="empty-state">{t.workspaceUi.photosWaiting}</p>
        ) : null}
        {selected === 'delivery' && delivery}
      </div>
    </div>
  );
}
function BriefPanel({
  workspace: w,
  beforeShoot,
  sentInvitation,
  inProject,
}: {
  workspace: Workspace;
  beforeShoot: boolean;
  sentInvitation: boolean;
  inProject: boolean;
}) {
  const t = useStrings();
  const { language } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [params, setParams] = useSearchParams();
  const scheduling =
    beforeShoot && params.has('change-time') && ['pending', 'confirmed'].includes(w.booking.status);
  const editingInvitation = sentInvitation && params.get('invitation') === 'edit';
  const closeEditor = () => {
    setEditing(false);
    if (scheduling || editingInvitation) {
      const next = new URLSearchParams(params);
      next.delete('change-time');
      next.delete('invitation');
      setParams(next, { replace: true });
    }
  };
  const [requesting, setRequesting] = useState<string | null>(null);
  const [referenceUploading, setReferenceUploading] = useState(false);
  const create = useTask(async (brief: Workspace['briefs'][number]['content']) => {
    await post(`/v1/bookings/${w.booking.id}/brief-versions`, brief);
    closeEditor();
  });
  const approve = useTask(async (id: string) =>
    post(`/v1/bookings/${w.booking.id}/brief-versions/${id}/approve`),
  );
  const [reason, setReason] = useState('');
  const request = useTask(async (id: string) => {
    await post(`/v1/bookings/${w.booking.id}/brief-versions/${id}/revision`, { reason });
    setRequesting(null);
  });
  const canRespond =
    beforeShoot &&
    ['pending', 'confirmed'].includes(w.booking.status) &&
    (w.isClient || w.canManage);
  const editable = canRespond && w.isClient;
  const latest = w.briefs[0];
  const agreed = w.briefs.find((i) => i.version === w.booking.agreedBriefVersion);
  const needsApproval =
    canRespond &&
    latest &&
    latest.status !== 'closed' &&
    (w.isClient ? !latest.clientApproved : !latest.providerApproved);
  const pendingProvider = beforeShoot && w.booking.status === 'pending' && w.canManage;
  const baseline = latest?.content ??
    w.project.brief ?? {
      title: w.project.title,
      concept: w.project.idea,
      shotList: [],
      lighting: [],
      checklist: [],
      milestones: [],
    };
  return (
    <section className="panel booking-brief">
      <header className="booking-section-heading">
        <h2>{t.booking.brief}</h2>
        {editable && !sentInvitation ? (
          <Action secondary onClick={() => setEditing(true)}>
            {t.booking.editBrief}
          </Action>
        ) : null}
      </header>
      {agreed && agreed.id !== latest?.id && (
        <details className="agreed-brief">
          <summary>
            {t.workspaceUi.agreementCurrent} · {t.booking.version} {agreed.version}
          </summary>
          <BriefAuthor workspace={w} brief={agreed} />
          <BriefContent workspace={w} brief={agreed} inProject={inProject} />
        </details>
      )}
      {latest ? (
        <article className="brief-version">
          <div className="brief-version-heading">
            <h3>
              {latest.status === 'closed'
                ? t.workspaceUi.proposalClosed
                : agreed?.id === latest.id
                  ? t.workspaceUi.agreementCurrent
                  : ['pending', 'confirmed'].includes(w.booking.status) && beforeShoot
                    ? t.workspaceUi.proposalPending
                    : t.booking.briefHistory}{' '}
              · {t.booking.version} {latest.version}
            </h3>
            <BriefAuthor workspace={w} brief={latest} />
          </div>
          {latest.status === 'closed' && latest.revisionReason && (
            <p>
              <strong>{t.booking.reason}:</strong> {latest.revisionReason}
            </p>
          )}
          {latest.id !== agreed?.id && (agreed ?? w.briefs[1]) && (
            <BriefChanges
              workspace={w}
              before={(agreed ?? w.briefs[1]).content}
              after={latest.content}
            />
          )}
          {latest.id !== agreed?.id && (agreed ?? w.briefs[1]) ? (
            <details className="proposal-content">
              <summary>{language === 'vi' ? 'Xem toàn bộ đề xuất' : 'View full proposal'}</summary>
              <BriefContent workspace={w} brief={latest} inProject={inProject} />
            </details>
          ) : (
            <BriefContent workspace={w} brief={latest} inProject={inProject} />
          )}
        </article>
      ) : (
        <>
          <p>{t.booking.noBrief}</p>
          <BriefReferences workspace={w} paths={w.project.referencePaths} />
        </>
      )}
      {latest && (needsApproval || (pendingProvider && latest.status !== 'closed')) ? (
        <div className="row wrap">
          {needsApproval && !pendingProvider ? (
            <Action
              pending={approve.isPending}
              disabled={isOptimisticId(latest.id)}
              onClick={() => approve.mutate(latest.id)}
            >
              {t.booking.approveBrief}
            </Action>
          ) : null}
          <Action
            secondary
            disabled={isOptimisticId(latest.id) || latest.version === w.booking.agreedBriefVersion}
            onClick={() => {
              setReason('');
              setRequesting(latest.id);
            }}
          >
            {t.booking.requestBriefRevision}
          </Action>
        </div>
      ) : null}
      <Feedback error={approve.error} success={request.isSuccess ? t.saved : null} />
      {w.briefs.slice(1).some((i) => i.id !== agreed?.id) ? (
        <section className="booking-brief-history">
          <h3>{t.booking.briefHistory}</h3>
          {w.briefs
            .slice(1)
            .filter((i) => i.id !== agreed?.id)
            .map((brief) => (
              <BriefHistoryItem key={brief.id} workspace={w} brief={brief} inProject={inProject} />
            ))}
        </section>
      ) : null}
      {editable && (editing || scheduling || editingInvitation) ? (
        <Modal
          className="brief-editor-modal"
          title={
            scheduling
              ? t.workspaceUi.proposeShootTime
              : editingInvitation
                ? t.booking.editInvitation
                : t.booking.editBrief
          }
          pending={create.isPending}
          onClose={closeEditor}
        >
          <BriefEditor
            booking={w.booking}
            scheduleOnly={scheduling}
            editInvitation={editingInvitation}
            references={
              !scheduling
                ? (paths, onChange) => (
                    <BriefReferenceEditor
                      workspace={w}
                      paths={paths}
                      onChange={onChange}
                      onBusyChange={setReferenceUploading}
                    />
                  )
                : undefined
            }
            key={latest?.id ?? w.booking.id}
            initial={{
              ...baseline,
              requirements: {
                ...(baseline.requirements ?? {
                  genre: 'portrait',
                  locationType: 'studio',
                  location: '',
                  people: 1,
                  photoCount: Math.max(10, w.proofing.quota),
                  retouchedCount: w.proofing.quota,
                  revisionLimit: w.proofing.revisions,
                  budget: w.booking.totalPrice,
                  crew: '',
                  notes: '',
                  referencePaths: w.project.referencePaths,
                }),
                scheduledStart: baseline.requirements?.scheduledStart ?? w.booking.scheduledStart,
                scheduledEnd: baseline.requirements?.scheduledEnd ?? w.booking.scheduledEnd,
              },
            }}
            onSave={(value) => create.mutate(value)}
            pending={create.isPending || referenceUploading}
            error={create.error}
          />
        </Modal>
      ) : null}
      {canRespond && requesting ? (
        <Modal title={t.booking.requestBriefRevision} onClose={() => setRequesting(null)}>
          <Form onSubmit={() => request.mutate(requesting)}>
            <Area label={t.booking.reason} value={reason} onChange={setReason} required />
            <Feedback error={request.error} />
            <Action type="submit" disabled={!reason.trim()} pending={request.isPending}>
              {t.booking.send}
            </Action>
          </Form>
        </Modal>
      ) : null}
    </section>
  );
}

function BriefHistoryItem({
  workspace,
  brief,
  inProject,
}: {
  workspace: Workspace;
  brief: Workspace['briefs'][number];
  inProject: boolean;
}) {
  const t = useStrings();
  const { language } = useLanguage();
  const [full, setFull] = useState(false);
  const previous = workspace.briefs.find((item) => item.version === brief.version - 1);
  const status =
    brief.status === 'closed'
      ? t.workspaceUi.proposalClosed
      : brief.clientApproved && brief.providerApproved
        ? language === 'vi'
          ? 'Đã xác nhận'
          : 'Confirmed'
        : t.workspaceUi.proposalPending;
  return (
    <details className="version-record">
      <summary>
        <strong>
          {t.booking.version} {brief.version}
        </strong>
        <span>{status}</span>
        {brief.createdAt && <time dateTime={brief.createdAt}>{dateTime(brief.createdAt)}</time>}
      </summary>
      <BriefAuthor workspace={workspace} brief={brief} />
      {brief.status === 'closed' && brief.revisionReason && (
        <p>
          <strong>{t.booking.reason}:</strong> {brief.revisionReason}
        </p>
      )}
      {previous && !full && (
        <BriefChanges workspace={workspace} before={previous.content} after={brief.content} />
      )}
      {previous && (
        <Action secondary onClick={() => setFull(!full)}>
          {full
            ? language === 'vi'
              ? 'Chỉ xem thay đổi'
              : 'Changes only'
            : language === 'vi'
              ? 'Xem toàn bộ'
              : 'View complete version'}
        </Action>
      )}
      {(full || !previous) && (
        <BriefContent workspace={workspace} brief={brief} inProject={inProject} />
      )}
    </details>
  );
}

function BriefAuthor({ brief }: { workspace: Workspace; brief: Workspace['briefs'][number] }) {
  const { language } = useLanguage();
  const author = brief.authorName;
  return author ? (
    <p>
      {language === 'vi' ? 'Người tạo' : 'Author'}: {author}
    </p>
  ) : null;
}

function BriefReferenceEditor({
  workspace,
  paths,
  onChange,
  onBusyChange,
}: {
  workspace: Workspace;
  paths: string[];
  onChange: (paths: string[]) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const t = useStrings();
  const { language } = useLanguage();
  const controller = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  useEffect(
    () => () => {
      controller.current?.abort();
      onBusyChange(false);
    },
    [onBusyChange],
  );
  async function add(file: File) {
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    onBusyChange(true);
    setError(null);
    try {
      const result = await upload(file, 'brief-references', undefined, undefined, {
        signal: current.signal,
      });
      current.signal.throwIfAborted();
      onChange([...paths, result.storagePath]);
    } catch (cause) {
      if (!current.signal.aborted)
        setError(cause instanceof Error ? cause : new Error(String(cause)));
    } finally {
      if (controller.current === current) controller.current = null;
      setBusy(false);
      onBusyChange(false);
    }
  }
  return (
    <div className="reference-image-field">
      <strong>{t.project.reference}</strong>
      <BriefReferences
        workspace={workspace}
        paths={paths}
        onRemove={busy ? undefined : (index) => onChange(paths.filter((_, i) => i !== index))}
      />
      <FilePicker
        label={language === 'vi' ? 'Thêm ảnh' : 'Add image'}
        onFile={add}
        disabled={busy || paths.length >= 12}
      />
      {busy && (
        <Action secondary onClick={() => controller.current?.abort()}>
          {language === 'vi' ? 'Hủy tải lên' : 'Cancel upload'}
        </Action>
      )}
      <Feedback error={error} />
    </div>
  );
}

function BriefChanges({
  workspace,
  before,
  after,
}: {
  workspace: Workspace;
  before: Workspace['briefs'][number]['content'];
  after: Workspace['briefs'][number]['content'];
}) {
  const t = useStrings();
  const { language } = useLanguage();
  const changes = briefDiff(before, after);
  const oldPaths = before.requirements?.referencePaths ?? [];
  const newPaths = after.requirements?.referencePaths ?? [];
  const added = newPaths.filter((path) => !oldPaths.includes(path));
  const removed = oldPaths.filter((path) => !newPaths.includes(path));
  if (!changes.length) return null;
  const labels: Record<string, string> = {
    title: t.project.name,
    concept: t.project.concept,
    genre: t.workspaceUi.genre,
    location: t.workspaceUi.location,
    locationType: t.workspaceUi.locationType,
    people: t.workspaceUi.people,
    photoCount: t.workspaceUi.photos,
    retouchedCount: t.workspaceUi.retouched,
    revisionLimit: t.workspaceUi.revisions,
    quantity: t.workspaceUi.quantity,
    deliveryDueAt: t.workspaceUi.deliveryDue,
    highlightsDueAt: t.workspaceUi.highlightsDue,
    previewDueAt: t.workspaceUi.previewDue,
    selectionDueAt: t.workspaceUi.selectionDue,
    budget: t.workspaceUi.budget,
    crew: t.workspaceUi.crew,
    notes: t.workspaceUi.notes,
    scheduledStart: t.booking.start,
    scheduledEnd: t.booking.end,
    referencePaths: t.project.reference,
    shotList: t.project.shotList,
    lighting: t.project.lighting,
    checklist: t.project.checklist,
    milestones: t.project.milestones,
  };
  const format = (value: string | number | string[] | undefined, key: string) => {
    if (key === 'referencePaths') return String(Array.isArray(value) ? value.length : 0);
    if (Array.isArray(value)) return value.join(', ') || '—';
    if (
      typeof value === 'string' &&
      (key.startsWith('scheduled') || key.endsWith('At')) &&
      Number.isFinite(Date.parse(value))
    )
      return dateTime(value, language, SHOOT_TIME_ZONE);
    return value == null || value === '' ? '—' : String(value);
  };
  return (
    <section className="brief-changes" aria-label={language === 'vi' ? 'Thay đổi' : 'Changes'}>
      <strong>
        {language === 'vi' ? 'Thay đổi' : 'Changes'} ({changes.length})
      </strong>
      <ul>
        {changes.map(({ key, before: oldValue, after: newValue }) => (
          <li key={key}>
            <strong>{labels[key] ?? key}</strong>
            <del>
              <small>{t.site.beforeChange}</small>
              {format(oldValue, key)}
            </del>
            <ins>
              <small>{t.site.afterChange}</small>
              {format(newValue, key)}
            </ins>
            {key === 'referencePaths' && Array.isArray(oldValue) && Array.isArray(newValue) && (
              <>
                {' '}
                ({language === 'vi' ? 'thêm' : 'added'}{' '}
                {newValue.filter((path) => !oldValue.includes(path)).length},{' '}
                {language === 'vi' ? 'xóa' : 'removed'}{' '}
                {oldValue.filter((path) => !newValue.includes(path)).length})
              </>
            )}
          </li>
        ))}
      </ul>
      {added.length > 0 && (
        <>
          <p>{language === 'vi' ? 'Ảnh đã thêm' : 'Added images'}</p>
          <BriefReferences workspace={workspace} paths={added} />
        </>
      )}
      {removed.length > 0 && (
        <>
          <p>{language === 'vi' ? 'Ảnh đã xóa' : 'Removed images'}</p>
          <BriefReferences workspace={workspace} paths={removed} />
        </>
      )}
    </section>
  );
}

function BriefContent({
  workspace: w,
  brief,
  inProject,
}: {
  workspace: Workspace;
  brief: Workspace['briefs'][number];
  inProject: boolean;
}) {
  const t = useStrings();
  return (
    <>
      {brief.content.concept && (!inProject || brief.content.concept !== w.project.idea) && (
        <p className="brief-concept">{brief.content.concept}</p>
      )}
      {brief.content.requirements && (
        <>
          <BriefRequirements booking={w.booking} brief={brief} />
          {brief.content.requirements.budget != null &&
            brief.content.requirements.budget !== w.booking.totalPrice && (
              <p>
                {t.workspaceUi.budget} · {currency(brief.content.requirements.budget)}
              </p>
            )}
          <BriefReferences
            workspace={w}
            paths={brief.content.requirements.referencePaths}
            brief={brief}
          />
        </>
      )}
      {(['shotList', 'lighting', 'checklist'] as const).map((key) =>
        brief.content[key].length ? (
          <div key={key}>
            <h3>{t.project[key]}</h3>
            <ul>
              {brief.content[key].map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
    </>
  );
}

function BriefRequirements({
  booking,
  brief,
}: {
  booking: Workspace['booking'];
  brief: Workspace['briefs'][number];
}) {
  const scope = brief.content.requirements!;
  const changedDate = (date: string | undefined, current: string) =>
    date && Date.parse(date) !== Date.parse(current)
      ? dateTime(date, undefined, SHOOT_TIME_ZONE)
      : undefined;
  const start = changedDate(scope.scheduledStart, booking.scheduledStart);
  const end = changedDate(scope.scheduledEnd, booking.scheduledEnd);
  const people = ['event', 'yearbook', 'wedding', 'family'].includes(scope.genre)
    ? scope.people
    : undefined;
  return <ProjectAgreementFacts scope={scope} start={start} end={end} people={people} />;
}

function BriefReferences({
  workspace,
  paths = [],
  brief,
  onRemove,
}: {
  workspace: Workspace;
  paths?: string[];
  brief?: Workspace['briefs'][number];
  onRemove?: (index: number) => void;
}) {
  const t = useStrings();
  const { language } = useLanguage();
  const [preview, setPreview] = useState<string | null>(null);
  if (!paths.length) return null;
  const versions = brief && !isOptimisticId(brief.id) ? [brief] : workspace.briefs;
  return (
    <div className="reference-images">
      {paths.map((path, index) => {
        const saved = versions.find(
          (version) =>
            !isOptimisticId(version.id) &&
            version.content.requirements?.referencePaths?.includes(path),
        );
        const savedIndex = saved?.content.requirements?.referencePaths?.indexOf(path) ?? -1;
        return (
          <div key={`${index}-${path}`}>
            <InlineImage
              alt={`${t.project.reference} ${index + 1}`}
              onOpen={setPreview}
              source={
                saved && savedIndex >= 0
                  ? {
                      kind: 'signed',
                      value: `/v1/bookings/${workspace.booking.id}/brief-versions/${saved.id}/reference?index=${savedIndex}`,
                    }
                  : { kind: 'reference', value: path }
              }
            />
            {onRemove && (
              <Action secondary onClick={() => onRemove(index)}>
                {language === 'vi' ? 'Xóa' : 'Remove'}
              </Action>
            )}
          </div>
        );
      })}
      {preview && (
        <PhotoViewer
          photos={[{ url: preview, caption: t.project.reference }]}
          index={0}
          onChange={() => undefined}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}
function DeliveryPanel({ workspace: w, now }: { workspace: Workspace; now: number }) {
  const t = useStrings();
  const queryClient = useQueryClient();
  const [removeFile, setRemoveFile] = useState<{ id: string; fileName: string }>();
  const removeDelivery = useTask(async (id: string) => {
    await api(`/v1/bookings/${w.booking.id}/deliveries/${id}`, { method: 'DELETE' });
    await queryClient.invalidateQueries({
      predicate: ({ queryKey }) => matchesWorkspace(queryKey[2], w.booking.id),
    });
    setRemoveFile(undefined);
  });
  const [rating, setRating] = useState(w.review?.rating ?? 5);
  const [comment, setComment] = useState(w.review?.comment ?? '');
  const canResubmit = Boolean(
    w.review?.isHidden &&
    w.review.moderationReason &&
    !w.review.reassessmentRequestedAt &&
    !w.review.deletedAt,
  );
  const transfer = useFileTransfer();
  const [position, setPosition] = useState(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const add = useTask(async (batch: DeliveryUpload[]) => {
    for (const [index, item] of batch.entries()) {
      if (!mounted.current) return;
      setPosition(index);
      let registered = false;
      await transfer.run(async (control) => {
        await uploadDelivery(w.booking.id, item, control);
        registered = true;
      });
      if (!registered) return;
    }
  });
  const targets = w.isProvider && w.booking.status === 'proofing' ? retouchPhotos(w) : null;
  const [savingLink, setSavingLink] = useState(false);
  const editingDelivery = w.isProvider && w.booking.status === 'proofing';
  const filesByPhoto = new Map(w.deliveries.map((file) => [file.originalImageId, file]));
  const photoFormats =
    'image/jpeg,image/png,image/webp,.dng,.cr2,.cr3,.nef,.arw,.raf,.orf,.rw2,.raw';
  const review = useTask(async () =>
    canResubmit
      ? patch(`/v1/bookings/${w.booking.id}/review`, { rating, comment })
      : post(`/v1/bookings/${w.booking.id}/reviews`, { rating, comment }),
  );
  return (
    <section className="panel booking-delivery">
      <h2>{t.booking.delivery}</h2>
      {w.booking.status === 'completed' && <PortfolioSamples workspace={w} />}
      {['delivered', 'completed'].includes(w.booking.status) &&
        w.deliveries.some((file) => !file.driveUrl) && (
          <>
            {w.isClient && <p>{t.workspaceUi.finalFileHint}</p>}
            <DeliveryArchive bookingId={w.booking.id} files={w.deliveries} />
          </>
        )}
      {w.booking.status === 'proofing' && w.isProvider && w.gallery ? (
        <>
          <PreviewSources
            delivery
            bookingId={w.booking.id}
            round={w.gallery.round}
            sources={w.deliveries.flatMap((file) =>
              file.driveUrl
                ? [{ id: file.id, url: file.driveUrl, label: file.fileName, selectedNames: [] }]
                : [],
            )}
            onBusyChange={setSavingLink}
          >
            <FilePicker
              label={t.workspaceUi.deliverArchive}
              accept={photoFormats + ',.zip'}
              multiple
              onFiles={(files) => {
                setPosition(0);
                add.mutate(files.map((file) => ({ file, round: w.gallery?.round })));
              }}
              disabled={add.isPending}
            />
            <BookingControls
              workspace={w}
              now={now}
              photoDeliveryOnly
              uploadsPending={add.isPending || savingLink}
            />
          </PreviewSources>
        </>
      ) : null}
      {targets?.map((photo, index) => {
        const originalImageId = photo.originalImageId ?? photo.id;
        const current = filesByPhoto.get(originalImageId);
        return (
          <div className="retouch-delivery" key={originalImageId}>
            <PreviewThumbnail photo={photo} />
            <div>
              <strong>
                {t.profileUi.photo} {index + 1}
              </strong>
              {current && (
                <div role="status">
                  <a href={current.url || undefined} target="_blank" rel="noreferrer">
                    {current.fileName}
                  </a>
                  {!isOptimisticId(current.id) && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setRemoveFile(current)}
                    >
                      {t.delete}
                    </button>
                  )}
                </div>
              )}
            </div>
            <FilePicker
              label={current ? t.workspaceUi.replaceDelivery : t.workspaceUi.chooseDelivery}
              accept={photoFormats}
              onFile={(file) => {
                setPosition(0);
                add.mutate([{ file, originalImageId, round: w.gallery?.round }]);
              }}
              disabled={add.isPending}
            />
          </div>
        );
      })}
      {add.isPending && (
        <div className="row wrap" role="status">
          <span>
            {add.variables.length > 1 && `${position + 1}/${add.variables.length} · `}
            {add.variables[position]?.file.name}
          </span>
          {transfer.stage === 'registering' ? (
            t.workspaceUi.registeringFile
          ) : (
            <>
              <progress max={1} value={transfer.progress} aria-label={t.booking.addDelivery} />
              <Action secondary onClick={transfer.cancel}>
                {t.cancel}
              </Action>
            </>
          )}
        </div>
      )}
      {transfer.stage === 'cancelled' && <p role="status">{t.statuses.cancelled}</p>}
      <Feedback error={add.error} />
      {add.isError && add.variables && (
        <div className="row wrap">
          <Action
            secondary
            onClick={() => {
              const rest = add.variables.slice(position);
              setPosition(0);
              add.mutate(rest);
            }}
          >
            {t.retry}
          </Action>
          <Action secondary onClick={() => add.reset()}>
            {t.site.removeFile}
          </Action>
        </div>
      )}
      {w.deliveries
        .filter((file) => !editingDelivery || (!file.driveUrl && !file.originalImageId))
        .map((file) => (
          <div className="delivery-file-row" key={file.id}>
            <a
              className="list-row"
              href={file.url || undefined}
              download={file.driveUrl ? undefined : file.fileName}
              target="_blank"
              rel="noreferrer"
              aria-disabled={isOptimisticId(file.id) || !file.url}
              tabIndex={isOptimisticId(file.id) || !file.url ? -1 : undefined}
            >
              {file.url &&
                !file.driveUrl &&
                ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimeType ?? '') && (
                  <img loading="lazy" className="delivery-file-preview" src={file.url} alt="" />
                )}
              <span className="delivery-file-name" title={file.fileName}>
                {file.fileName}
                {file.sizeBytes ? ` · ${(Number(file.sizeBytes) / 1048576).toFixed(1)} MiB` : ''}
              </span>
              <span>
                {isOptimisticId(file.id) || !file.url
                  ? t.sync.pending
                  : `${file.driveUrl ? t.workspaceUi.openDriveLink : t.booking.download} ↗`}
              </span>
            </a>
            {editingDelivery && !file.driveUrl && !isOptimisticId(file.id) && (
              <button type="button" className="text-button" onClick={() => setRemoveFile(file)}>
                {t.delete}
              </button>
            )}
          </div>
        ))}
      {removeFile && (
        <Modal
          title={t.site.removeFile}
          closeDisabled={removeDelivery.isPending}
          onClose={() => setRemoveFile(undefined)}
        >
          <p>{removeFile.fileName}</p>
          <Feedback error={removeDelivery.error} />
          <div className="row wrap modal-confirm-actions">
            <Action
              secondary
              disabled={removeDelivery.isPending}
              onClick={() => setRemoveFile(undefined)}
            >
              {t.cancel}
            </Action>
            <Action
              pending={removeDelivery.isPending}
              onClick={() => removeDelivery.mutate(removeFile.id)}
            >
              {t.delete}
            </Action>
          </div>
        </Modal>
      )}
      {w.isClient && w.review?.moderationReason ? (
        <p>
          {t.workspaceUi.reviewHidden} · {w.review.moderationReason}
        </p>
      ) : null}
      {w.isClient && w.booking.status === 'completed' && (!w.review || canResubmit) ? (
        <Form onSubmit={() => review.mutate()}>
          <h2>{t.booking.review}</h2>
          <fieldset className="review-star-picker">
            <legend>
              {t.booking.rating}
              <span className="required-marker" aria-hidden="true">
                {' '}
                *
              </span>
            </legend>
            {[1, 2, 3, 4, 5].map((stars) => (
              <label key={stars} data-filled={stars <= rating}>
                <input
                  type="radio"
                  name="rating"
                  required
                  value={stars}
                  checked={rating === stars}
                  aria-label={t.workspaceUi.starCount.replace('{count}', String(stars))}
                  onChange={() => setRating(stars)}
                />
                <span aria-hidden="true">★</span>
              </label>
            ))}
          </fieldset>
          <Area label={t.booking.comment} value={comment} onChange={setComment} />
          <Feedback error={review.error} />
          <Action type="submit" pending={review.isPending}>
            {canResubmit ? t.workspaceUi.resubmitReview : t.booking.submitReview}
          </Action>
        </Form>
      ) : w.review && !w.review.deletedAt ? (
        <blockquote className="review">
          <strong className="delivery-review-title">{t.booking.review}</strong>
          {'★'.repeat(w.review.rating)}
          <p>{w.review.comment}</p>
        </blockquote>
      ) : null}
    </section>
  );
}
