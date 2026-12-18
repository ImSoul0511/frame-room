import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  bookingDeliveryDeadlines,
  bookingStatusSchema,
  canStageDelivery,
  deliveryTermsSchema,
  shootConfirmationWindowMs,
  type Booking,
} from '@frameroom/shared';
import type { Workspace } from '../lib/types';
import { useAuth } from '../lib/auth';
import { isOptimisticId } from '../lib/optimistic-cache';
import { useApi, useTask } from '../lib/hooks';
import { useLanguage, useStrings } from '../lib/i18n';
import { currency, dateTime, patch, post } from '../lib/api';
import { InlineImage } from '../components/InlineImage';
import { uploadDelivery, type DeliveryUpload } from '../features/booking/deliveryUpload';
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
import {
  compareShootTimes,
  listedBookings,
  SHOOT_TIME_ZONE,
} from '../features/booking/booking-schedule';
import { projectMessagesUrl } from '../features/messaging/inbox-data';
import { useBookingClock } from '../features/booking/use-booking-clock';
import { useBookingWorkspace } from '../features/booking/use-booking-workspace';
import { ProjectOverview } from '../features/projects/ProjectOverview';
import { ProjectAgreementFacts } from '../features/projects/ProjectAgreementFacts';
import '../features/booking/booking-detail.css';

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
  const now = useBookingClock(data.data?.booking.scheduledStart, data.data?.booking.scheduledEnd);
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
  if (photosOnly) {
    return (
      <div className="booking-detail">
        {!inProject && (stage || showDelivery) && <Status status={b.status} label={statusLabel} />}
        {photoDeadlines}
        {delivery}
        {['delivered', 'completed'].includes(b.status) ? null : canProof &&
          (w.gallery || w.isProvider) ? (
          <GalleryPanel
            key={w.gallery?.round}
            workspace={w}
            onUploadBusyChange={setUploadingPreviews}
          />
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
  const photoLink = briefOnly &&
    (stage || b.status === 'delivered' || b.status === 'completed') && (
      <Link
        className="button-link"
        to={
          inProject
            ? '?tab=photos' + (params.has('booking') ? '&booking=' + b.id : '')
            : ['delivered', 'completed'].includes(b.status)
              ? '?tab=delivery'
              : '?tab=gallery'
        }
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
      <section className="panel booking-summary">
        {sentInvitation && <span className="eyebrow">{t.booking.sentInvitations}</span>}
        <header className="booking-section-heading">
          {inProject ? (
            <>
              <h2>{t.workspaceUi.projectOverview}</h2>
              {photoLink}
            </>
          ) : (
            <>
              <h1>{b.serviceName}</h1>
              <Status status={b.status} label={statusLabel} />
            </>
          )}
        </header>
        {!inProject && photoLink ? <div className="row wrap">{photoLink}</div> : null}
        {inProject ? (
          <ProjectOverview workspace={w} />
        ) : (
          <>
            <p>{w.studioName ?? (b.studioId ? t.nav.studio : t.messaging.personal)}</p>
            <dl className="booking-facts">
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
        {b.status === 'confirmed' && w.isProvider && now < Date.parse(b.scheduledEnd) && (
          <p className="muted">{t.workspaceUi.submissionWait}</p>
        )}
        {b.status === 'confirmed' && now >= Date.parse(b.scheduledEnd) ? (
          <p className="muted">
            {t.workspaceUi.shootConfirmationDue.replace(
              '{time}',
              dateTime(
                new Date(Date.parse(b.scheduledEnd) + shootConfirmationWindowMs).toISOString(),
                undefined,
                SHOOT_TIME_ZONE,
              ),
            )}
          </p>
        ) : null}
        <BookingControls
          key={b.version}
          workspace={w}
          now={now}
          hidePhotoActions
          sentInvitation={sentInvitation}
        />
      </section>
      {!inProject ? photoDeadlines : null}
      {b.status === 'delivered' ? <CompletionStatus booking={b} /> : null}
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
  const [requesting, setRequesting] = useState(false);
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
    setRequesting(false);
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
        <article className="brief-version">
          <h3>
            {t.workspaceUi.agreementCurrent} · {t.booking.version} {agreed.version}
          </h3>
          <BriefContent workspace={w} brief={agreed} inProject={inProject} />
        </article>
      )}
      {latest ? (
        <article className="brief-version">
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
          <BriefContent workspace={w} brief={latest} inProject={inProject} />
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
              setRequesting(true);
            }}
          >
            {t.booking.requestBriefRevision}
          </Action>
        </div>
      ) : null}
      <Feedback error={approve.error} success={request.isSuccess ? t.saved : null} />
      {w.briefs.slice(1).some((i) => i.id !== agreed?.id) ? (
        <details className="booking-brief-history">
          <summary>{t.booking.briefHistory}</summary>
          {w.briefs
            .slice(1)
            .filter((i) => i.id !== agreed?.id)
            .map((brief) => (
              <details key={brief.id}>
                <summary>
                  {t.booking.version} {brief.version}
                  {brief.createdAt ? ` · ${dateTime(brief.createdAt)}` : ''}
                </summary>
                <BriefContent workspace={w} brief={brief} inProject={inProject} />
              </details>
            ))}
        </details>
      ) : null}
      {editable && (editing || scheduling || editingInvitation) ? (
        <Modal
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
              !scheduling && (
                <BriefReferences
                  workspace={w}
                  paths={baseline.requirements?.referencePaths ?? w.project.referencePaths}
                />
              )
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
            pending={create.isPending}
            error={create.error}
          />
        </Modal>
      ) : null}
      {editable && requesting && latest ? (
        <Modal title={t.booking.requestBriefRevision} onClose={() => setRequesting(false)}>
          <Form onSubmit={() => request.mutate(latest.id)}>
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

function BriefContent({
  workspace: w,
  brief,
}: {
  workspace: Workspace;
  brief: Workspace['briefs'][number];
  inProject: boolean;
}) {
  const t = useStrings();
  return (
    <>
      {brief.content.concept ? (
        <p className="project-description brief-concept">{brief.content.concept}</p>
      ) : null}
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
}: {
  workspace: Workspace;
  paths?: string[];
  brief?: Workspace['briefs'][number];
}) {
  const t = useStrings();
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
          <InlineImage
            key={`${index}-${path}`}
            alt={`${t.project.reference} ${index + 1}`}
            source={
              saved && savedIndex >= 0
                ? {
                    kind: 'signed',
                    value: `/v1/bookings/${workspace.booking.id}/brief-versions/${saved.id}/reference?index=${savedIndex}`,
                  }
                : { kind: 'reference', value: path }
            }
          />
        );
      })}
    </div>
  );
}
function DeliveryPanel({ workspace: w, now }: { workspace: Workspace; now: number }) {
  const t = useStrings();
  const [rating, setRating] = useState(w.review?.rating ?? 5);
  const [comment, setComment] = useState(w.review?.comment ?? '');
  const canResubmit = Boolean(
    w.review?.isHidden &&
    w.review.moderationReason &&
    !w.review.reassessmentRequestedAt &&
    !w.review.deletedAt,
  );
  const add = useTask((transfer: DeliveryUpload) => uploadDelivery(w.booking.id, transfer));
  const targets = w.isProvider && w.booking.status === 'proofing' ? retouchPhotos(w) : null;
  const [savingLink, setSavingLink] = useState(false);
  const editingDelivery = w.isProvider && w.booking.status === 'proofing';
  const hasDrivePicks = w.driveSources?.some((source) => source.selectedNames.length);
  const filesByPhoto = new Map(w.deliveries.map((file) => [file.originalImageId, file]));
  const photoFormats =
    'image/jpeg,image/png,image/webp,.dng,.cr2,.cr3,.nef,.arw,.raf,.orf,.rw2,.raw';
  const review = useTask(async () =>
    canResubmit
      ? patch(`/v1/bookings/${w.booking.id}/review`, { rating, comment })
      : post(`/v1/bookings/${w.booking.id}/reviews`, { rating, comment }),
  );
  return (
    <section className="panel">
      <h2>{t.booking.delivery}</h2>
      {w.booking.status === 'completed' && <PortfolioSamples workspace={w} />}
      {['delivered', 'completed'].includes(w.booking.status) &&
        w.deliveries.some((file) => !file.driveUrl) && (
          <>
            <p>{t.workspaceUi.finalFileHint}</p>
            <DeliveryArchive bookingId={w.booking.id} files={w.deliveries} />
          </>
        )}
      {w.booking.status === 'proofing' && w.isProvider && w.gallery ? (
        <>
          <p role="status">
            {targets?.length
              ? t.workspaceUi.retouchDeliveryHint
              : workspaceProofingStage(w) === 'awaitingSelectionApproval'
                ? t.workspaceUi.stageFilesHint
                : t.workspaceUi.deliverFilesHint}
          </p>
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
              label={
                targets?.length && !hasDrivePicks
                  ? t.workspaceUi.deliverArchive
                  : t.booking.addDelivery
              }
              accept={targets?.length && !hasDrivePicks ? '.zip' : photoFormats + ',.zip'}
              onFile={(file) => add.mutate({ file })}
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
      {w.booking.status === 'delivered' && (
        <BookingControls workspace={w} now={now} photoDeliveryOnly />
      )}
      {editingDelivery && <p className="muted">{t.workspaceUi.originalFileHint}</p>}
      {targets?.map((photo) => {
        const originalImageId = photo.originalImageId ?? photo.id;
        const current = filesByPhoto.get(originalImageId);
        return (
          <div className="retouch-delivery" key={originalImageId}>
            <PreviewThumbnail photo={photo} />
            <div>
              <strong>{photo.caption || t.booking.selected}</strong>
              {current && (
                <div role="status">
                  <a href={current.url || undefined} target="_blank" rel="noreferrer">
                    {current.fileName}
                  </a>
                </div>
              )}
            </div>
            <FilePicker
              label={current ? t.workspaceUi.replaceDelivery : t.workspaceUi.chooseDelivery}
              accept={photoFormats}
              onFile={(file) => add.mutate({ file, originalImageId, round: w.gallery?.round })}
              disabled={add.isPending}
            />
          </div>
        );
      })}
      <Feedback error={add.error} />
      {add.isError && add.variables && (
        <Action secondary onClick={() => add.mutate(add.variables)}>
          {t.retry}
        </Action>
      )}
      {w.deliveries
        .filter((file) => !editingDelivery || (!file.driveUrl && !file.originalImageId))
        .map((file) => (
          <a
            className="list-row"
            href={file.url || undefined}
            download={file.driveUrl ? undefined : file.fileName}
            key={file.id}
            target="_blank"
            rel="noreferrer"
            aria-disabled={isOptimisticId(file.id) || !file.url}
            tabIndex={isOptimisticId(file.id) || !file.url ? -1 : undefined}
          >
            <span>
              {file.fileName}
              {file.sizeBytes ? ` · ${(Number(file.sizeBytes) / 1048576).toFixed(1)} MiB` : ''}
            </span>
            <span>
              {isOptimisticId(file.id) || !file.url
                ? t.sync.pending
                : `${file.driveUrl ? t.workspaceUi.openDriveLink : t.booking.download} ↗`}
            </span>
          </a>
        ))}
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
          {'★'.repeat(w.review.rating)}
          <p>{w.review.comment}</p>
        </blockquote>
      ) : null}
    </section>
  );
}
