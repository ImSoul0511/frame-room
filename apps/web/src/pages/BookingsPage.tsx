import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Booking } from '@frameroom/shared';
import type { Workspace } from '../lib/types';
import { isOptimisticId } from '../lib/optimistic-cache';
import { useApi, useTask } from '../lib/hooks';
import { useLanguage, useStrings } from '../lib/i18n';
import { api, currency, dateTime, patch, post, supabase } from '../lib/api';
import { uploadDelivery, type DeliveryUpload } from '../features/booking/deliveryUpload';
import { useQueryClient } from '@tanstack/react-query';
import {
  Action,
  Area,
  Feedback,
  FilePicker,
  Form,
  Modal,
  NumberField,
  PageHeading,
  QueryState,
  Status,
} from '../components/ui';
import { BriefEditor } from '../features/projects/BriefEditor';
import { BookingControls } from '../features/booking/BookingControls';
import { BookingMilestones } from '../features/booking/BookingMilestones';
import { GalleryPanel } from '../features/booking/GalleryPanel';
import { CompletionStatus } from '../features/booking/CompletionStatus';
import { BookingCalendar } from '../features/booking/BookingCalendar';
import { BookingTimeRange } from '../features/booking/BookingTimeRange';
import { confirmedBookings, SHOOT_TIME_ZONE } from '../features/booking/booking-schedule';
import { projectMessagesUrl } from '../features/messaging/inbox-data';
import '../features/booking/booking-detail.css';

export function BookingsPage() {
  const t = useStrings();
  const list = useApi<Booking[]>('/v1/bookings');
  const bookings = confirmedBookings(list.data ?? []);
  return (
    <>
      <PageHeading
        title={t.workspaceUi.bookings}
        subtitle={t.design.calendarDescription}
        action={
          <Link className="button-link dark" to="/explore">
            {t.workspaceUi.newBooking}
          </Link>
        }
      />
      <QueryState query={list} empty={bookings.length === 0} emptyMessage={t.booking.empty} />
      <ol className="booking-list">
        {bookings.map((b, index) => (
          <li key={b.id} className="booking-list-item">
            <Link
              to={`/bookings/${b.id}`}
              className="booking-card"
              aria-disabled={isOptimisticId(b.id)}
              tabIndex={isOptimisticId(b.id) ? -1 : undefined}
            >
              <span className="booking-order" aria-hidden="true">
                {index + 1}
              </span>
              <div className="booking-details">
                <h2>{b.serviceName}</h2>
                <span>{b.clientName ? `${t.client}: ${b.clientName}` : t.client}</span>
                <BookingTimeRange start={b.scheduledStart} end={b.scheduledEnd} />
              </div>
              <span className="text-button">{t.design.viewBooking}</span>
            </Link>
          </li>
        ))}
      </ol>
      {list.isSuccess ? <BookingCalendar bookings={bookings} /> : null}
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
  const data = useApi<Workspace>(`/v1/bookings/${id}/workspace`, true, (workspace) =>
    ['pending', 'running'].includes(workspace?.gallery?.groupingStatus ?? '') ? 4000 : 30000,
  );
  const [tab, setTab] = useState('brief');
  const [uploadingPreviews, setUploadingPreviews] = useState(false);
  const client = useQueryClient();
  useEffect(() => {
    const roomId = data.data?.room?.id;
    if (!supabase || !roomId) return;
    const channel = supabase
      .channel(`room:${roomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'room_milestones', filter: `room_id=eq.${roomId}` },
        () => void client.invalidateQueries({ queryKey: ['api'] }),
      )
      .subscribe();
    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [data.data?.room?.id, client]);
  if (!data.data) return <QueryState query={data} />;
  const w = data.data;
  const b = w.booking;
  const hasRoom = Boolean(w.room) && ['confirmed', 'in_progress'].includes(b.status);
  const canProof = ['in_progress', 'proofing', 'delivered', 'completed'].includes(b.status);
  if (photosOnly) {
    return (
      <div className="booking-detail">
        {canProof && (w.gallery || w.isProvider) ? (
          <GalleryPanel
            key={`${w.gallery?.round}-${w.gallery?.status}`}
            workspace={w}
            onUploadBusyChange={setUploadingPreviews}
          />
        ) : (
          <p className="empty-state">{t.workspaceUi.photosWaiting}</p>
        )}
        {canProof && (w.isProvider || ['delivered', 'completed'].includes(b.status)) ? (
          <DeliveryPanel workspace={w} />
        ) : null}
        {canProof && (w.isProvider || b.status === 'delivered') ? (
          <BookingControls
            key={b.version}
            workspace={w}
            photoDeliveryOnly
            uploadsPending={uploadingPreviews}
          />
        ) : null}
      </div>
    );
  }
  const tabs = canProof ? (['brief', 'gallery', 'delivery'] as const) : (['brief'] as const);
  const selected = tabs.find((key) => key === tab) ?? 'brief';
  const pendingText = b.studioId ? t.booking.waitingForStudio : t.booking.waitingForPhotographer;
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
          <Link to={`/projects/${b.projectId}`}>{w.project.title}</Link>
          {w.room ? <Link to={projectMessagesUrl(b.projectId)}>{t.project.messages}</Link> : null}
        </nav>
      ) : null}
      <section className="panel booking-summary">
        <header className="booking-section-heading">
          {inProject ? <h2>{b.serviceName}</h2> : <h1>{b.serviceName}</h1>}
          <Status status={b.status} />
        </header>
        <dl className="booking-facts">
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
        {b.status === 'pending' &&
        w.isClient &&
        w.briefs[0]?.clientApproved &&
        w.briefs[0].status !== 'closed' ? (
          <p className="muted">{pendingText}</p>
        ) : null}
        <BookingControls key={b.version} workspace={w} />
      </section>
      {b.status === 'delivered' ? <CompletionStatus booking={b} /> : null}
      {canProof ? (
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
        role={canProof ? 'tabpanel' : undefined}
        aria-labelledby={canProof ? `booking-tab-${selected}` : undefined}
      >
        {selected === 'brief' ? (
          <>
            <BriefPanel workspace={w} />
            {hasRoom && w.room ? (
              <BookingMilestones
                room={w.room}
                milestones={w.milestones}
                canManage={w.isProvider && !w.isClient}
              />
            ) : null}
          </>
        ) : selected === 'gallery' ? (
          <GalleryPanel key={`${w.gallery?.round}-${w.gallery?.status}`} workspace={w} />
        ) : selected === 'delivery' ? (
          <DeliveryPanel
            key={w.review?.reassessmentRequestedAt ?? String(w.review?.isHidden)}
            workspace={w}
          />
        ) : null}
      </div>
    </div>
  );
}
function BriefPanel({ workspace: w }: { workspace: Workspace }) {
  const t = useStrings();
  const [editing, setEditing] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const create = useTask(async (brief: Workspace['briefs'][number]['content']) => {
    await post(`/v1/bookings/${w.booking.id}/brief-versions`, brief);
    setEditing(false);
  });
  const approve = useTask(async (id: string) =>
    post(`/v1/bookings/${w.booking.id}/brief-versions/${id}/approve`),
  );
  const [reason, setReason] = useState('');
  const request = useTask(async (id: string) => {
    await post(`/v1/bookings/${w.booking.id}/brief-versions/${id}/revision`, { reason });
    setRequesting(false);
  });
  const editable =
    ['confirmed', 'in_progress'].includes(w.booking.status) ||
    (w.booking.status === 'pending' && (w.isClient || w.canManage));
  const latest = w.briefs[0];
  const needsApproval =
    editable &&
    latest &&
    latest.status !== 'closed' &&
    (w.isClient ? !latest.clientApproved : !latest.providerApproved);
  const pendingProvider = w.booking.status === 'pending' && w.canManage;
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
        {editable ? (
          <Action secondary onClick={() => setEditing(true)}>
            {t.booking.editBrief}
          </Action>
        ) : null}
      </header>
      {latest ? <BriefContent workspace={w} brief={latest} /> : <p>{t.booking.noBrief}</p>}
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
      {w.briefs.length > 1 ? (
        <details className="booking-brief-history">
          <summary>{t.booking.briefHistory}</summary>
          {w.briefs.slice(1).map((brief) => (
            <article key={brief.id}>
              <h3>
                {t.booking.version} {brief.version}
              </h3>
              <BriefContent workspace={w} brief={brief} />
            </article>
          ))}
        </details>
      ) : null}
      {editing ? (
        <Modal
          title={t.booking.editBrief}
          pending={create.isPending}
          onClose={() => setEditing(false)}
        >
          <BriefEditor
            booking={w.booking}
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
      {requesting && latest ? (
        <Modal title={t.booking.requestBriefRevision} onClose={() => setRequesting(false)}>
          <Form onSubmit={() => request.mutate(latest.id)}>
            <Area label={t.booking.reason} value={reason} onChange={setReason} />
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
}) {
  const t = useStrings();
  return (
    <>
      {brief.content.concept ? (
        <p className="project-description">{brief.content.concept}</p>
      ) : null}
      {brief.content.requirements ? <BriefRequirements booking={w.booking} brief={brief} /> : null}
      {(['shotList', 'lighting', 'checklist', 'milestones'] as const).map((key) =>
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
  booking: Booking;
  brief: Workspace['briefs'][number];
}) {
  const t = useStrings();
  const scope = brief.content.requirements!;
  const changedDate = (date: string | undefined, current: string) =>
    date && Date.parse(date) !== Date.parse(current)
      ? dateTime(date, undefined, SHOOT_TIME_ZONE)
      : undefined;
  const facts = [
    [t.workspaceUi.genre, t.genreLabels[scope.genre]],
    [t.workspaceUi.location, scope.location],
    [t.booking.start, changedDate(scope.scheduledStart, booking.scheduledStart)],
    [t.booking.end, changedDate(scope.scheduledEnd, booking.scheduledEnd)],
    [t.workspaceUi.photos, scope.photoCount],
    [t.workspaceUi.retouched, scope.retouchedCount],
    [t.workspaceUi.revisions, scope.revisionLimit],
    [
      t.workspaceUi.shootSize,
      ['event', 'yearbook', 'wedding', 'family'].includes(scope.genre) ? scope.people : undefined,
    ],
    [t.workspaceUi.crew, scope.crew],
    [
      t.workspaceUi.highlightsDue,
      scope.highlightsDueAt && dateTime(scope.highlightsDueAt, undefined, SHOOT_TIME_ZONE),
    ],
    [
      t.workspaceUi.deliveryDue,
      scope.deliveryDueAt && dateTime(scope.deliveryDueAt, undefined, SHOOT_TIME_ZONE),
    ],
  ];
  return (
    <>
      <dl className="booking-facts booking-scope">
        {facts.map(([label, value]) =>
          value !== undefined && value !== '' ? (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {scope.notes ? <p className="project-description">{scope.notes}</p> : null}
      {scope.referencePaths.map((path, index) => (
        <BriefReference
          key={path}
          url={`/v1/bookings/${booking.id}/brief-versions/${brief.id}/reference?index=${index}`}
          index={index}
        />
      ))}
    </>
  );
}

function BriefReference({ url, index }: { url: string; index: number }) {
  const t = useStrings();
  const load = useTask(async () => api<{ url: string }>(url));
  return (
    <div>
      {load.data ? (
        <a href={load.data.url} target="_blank" rel="noreferrer">
          {t.project.reference} {index + 1}
        </a>
      ) : (
        <Action
          secondary
          pending={load.isPending}
          onClick={() => load.mutate()}
        >{`${t.project.reference} ${index + 1}`}</Action>
      )}
      <Feedback error={load.error} />
    </div>
  );
}
function DeliveryPanel({ workspace: w }: { workspace: Workspace }) {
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
  const review = useTask(async () =>
    canResubmit
      ? patch(`/v1/bookings/${w.booking.id}/review`, { rating, comment })
      : post(`/v1/bookings/${w.booking.id}/reviews`, { rating, comment }),
  );
  return (
    <section className="panel">
      <h2>{t.booking.delivery}</h2>
      {w.isProvider &&
      w.booking.status === 'proofing' &&
      w.gallery?.status === 'selection_submitted' &&
      (!w.proofing.mode || w.gallery.approvedRound === w.gallery.round) &&
      !w.gallery.revisionRequestedAt ? (
        <>
          <p className="muted">{t.workspaceUi.originalFileHint}</p>
          <FilePicker
            label={t.booking.addDelivery}
            accept="image/jpeg,image/png,image/webp,.zip,.dng,.cr2,.cr3,.nef,.arw,.raf,.orf,.rw2,.raw"
            onFile={(file) => add.mutate({ file })}
            disabled={add.isPending}
          />
        </>
      ) : null}
      {w.deliveries.map((file) => (
        <a
          className="list-row"
          href={file.url || undefined}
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
            {isOptimisticId(file.id) || !file.url ? t.sync.pending : `${t.booking.download} ↗`}
          </span>
        </a>
      ))}
      <Feedback error={add.error} />
      {add.isError && add.variables && (
        <Action secondary onClick={() => add.mutate(add.variables)}>
          {t.retry}
        </Action>
      )}
      {w.isClient && w.review?.moderationReason ? (
        <p>
          {t.workspaceUi.reviewHidden} · {w.review.moderationReason}
        </p>
      ) : null}
      {w.isClient && w.booking.status === 'completed' && (!w.review || canResubmit) ? (
        <Form onSubmit={() => review.mutate()}>
          <h2>{t.booking.review}</h2>
          <NumberField
            label={t.booking.rating}
            value={rating}
            onChange={setRating}
            min={1}
            max={5}
          />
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
