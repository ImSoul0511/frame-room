import { useEffect, useRef, useState } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import type { CreativeProject } from '@frameroom/shared';
import { api } from '../lib/api';
import { useApi, useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { Action, Feedback, Modal, QueryState } from '../components/ui';
import { belongsToStudio, projectRole } from '../features/projects/project-list';
import { ProjectRoster } from '../features/projects/ProjectRoster';
import { ProjectMembers } from '../features/projects/ProjectMembers';
import { ProjectArchiveAction } from '../features/projects/ProjectArchiveAction';
import { ProjectHeader } from '../features/projects/ProjectHeader';
import { ProjectDiscussion } from '../features/projects/ProjectDiscussion';
import { useBookingWorkspace } from '../features/booking/use-booking-workspace';
import { projectMessagesUrl } from '../features/messaging/inbox-data';
import { BookingDetails } from './BookingsPage';
import { BookingProgress } from '../features/booking/BookingProgress';
import '../features/projects/project-workspace.css';

export function ProjectPage() {
  const t = useStrings();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const { session } = useAuth();
  const navigate = useNavigate();
  const { id = '', studioId } = useParams();
  const project = useApi<CreativeProject>(
    `/v1/creative-projects/${id}${studioId ? '?studioId=' + studioId : ''}`,
    true,
    30_000,
  );
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const content = useRef<HTMLDivElement>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const remove = useTask(() => api(`/v1/creative-projects/${id}`, { method: 'DELETE' }));
  const p = project.data;
  const inScope = !studioId || (p && belongsToStudio(p, studioId));
  const isOwner = p ? (p.canManageProject ?? p.ownerId === session?.user.id) : false;
  const selectedBooking = p?.projectBookings?.find((item) => item.id === params.get('booking'));
  const missingBooking =
    params.has('booking') && !selectedBooking && params.get('booking') !== p?.bookingId;
  const bookingId =
    inScope && !missingBooking && p && (p.canAccessBooking ?? isOwner)
      ? (selectedBooking?.id ?? p.bookingId ?? undefined)
      : undefined;
  const tabs = (['details', 'photos', 'settings'] as const).filter(
    (key) => key !== 'photos' || Boolean(bookingId),
  );
  const selected = tabs.find((key) => key === params.get('tab')) ?? 'details';
  const workspace = useBookingWorkspace(
    params.get('tab') === 'messages' ? undefined : bookingId,
    selected !== 'photos',
    selected === 'settings' ? 30_000 : undefined,
  );
  const showBooking =
    (selected === 'photos' || (params.has('booking') && selected === 'details')) &&
    !workspace.isLoading;
  useEffect(() => {
    if (!showBooking || !bookingId) return;
    const panel = content.current;
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: 'start' });
  }, [location.key, bookingId, showBooking]);
  if (!p || project.isError) return <QueryState query={project} />;
  if (!inScope || missingBooking || (params.has('booking') && !bookingId))
    return <p role="alert">{t.errors.not_found}</p>;
  if (params.get('tab') === 'messages' && bookingId)
    return <Navigate replace to={projectMessagesUrl(id, studioId, selectedBooking?.id)} />;
  const role = projectRole(t, p, session?.user.id);
  const roleLabel = t.workspaceUi.yourRole.replace('{role}', role);
  const personalRemoval =
    !isOwner &&
    ['rejected', 'cancelled'].includes(p.bookingStatus ?? '') &&
    (p.projectBookings ?? []).every((b) => ['rejected', 'cancelled'].includes(b.status)) &&
    (p.bookingRole === 'photographer' || p.bookingRole === 'manager');
  const allClosed =
    ['rejected', 'cancelled'].includes(p.bookingStatus ?? '') &&
    (p.projectBookings ?? []).every((booking) =>
      ['rejected', 'cancelled'].includes(booking.status),
    );
  const canDelete = personalRemoval || (isOwner && (!p.bookingId || allClosed));
  const localRemoval = personalRemoval || (isOwner && p.bookingStatus === 'cancelled' && allClosed);
  const deleteLabel = localRemoval ? t.project.removeFromList : t.project.deleteProject;
  const deleteHint = localRemoval
    ? t.project.removeFromListHint
    : canDelete
      ? t.project.deleteDescription
      : t.project.deleteBooked;
  return (
    <div className="project-workspace">
      <ProjectHeader
        project={
          selectedBooking
            ? {
                ...p,
                bookingId: selectedBooking.id,
                bookingStatus: selectedBooking.status,
                sentInvitation: null,
                serviceStudioName:
                  selectedBooking.providerType === 'studio' ? selectedBooking.name : null,
              }
            : p
        }
        workspace={workspace.data}
        summarizeBookings={!selectedBooking && (p.projectBookings?.length ?? 0) > 1}
        action={
          <div className="project-heading-actions">
            <ProjectDiscussion key={id} project={p} />
          </div>
        }
      />
      {studioId && bookingId && (
        <nav className="row wrap booking-project-links" aria-label={t.booking.project}>
          <Link to={`/studio/${studioId}/bookings/${bookingId}`}>{t.messaging.viewBooking}</Link>
        </nav>
      )}
      {tabs.length > 1 ? (
        <div className="tabs" role="tablist" aria-label={t.project.title}>
          {tabs.map((key) => (
            <button
              key={key}
              id={`project-tab-${key}`}
              role="tab"
              aria-controls={`project-panel-${key}`}
              aria-selected={selected === key}
              onClick={() =>
                setParams({
                  ...(selectedBooking && { booking: selectedBooking.id }),
                  ...(key !== 'details' && { tab: key }),
                })
              }
            >
              {key === 'photos' ? t.workspaceUi.projectPhotos : t.project[key]}
            </button>
          ))}
        </div>
      ) : null}
      <div
        ref={content}
        tabIndex={-1}
        className={`project-content project-content-${selected}`}
        id={`project-panel-${selected}`}
        role={tabs.length > 1 ? 'tabpanel' : undefined}
        aria-labelledby={tabs.length > 1 ? `project-tab-${selected}` : undefined}
      >
        {selected === 'details' ? (
          <>
            {bookingId || p.idea ? (
              <div className="project-content-main">
                {bookingId ? <BookingDetails key={bookingId} id={bookingId} inProject /> : null}
                {p.idea ? (
                  <section className="panel project-notes">
                    <h2>{t.workspaceUi.notes}</h2>
                    <p className="project-description">{p.idea}</p>
                  </section>
                ) : null}
              </div>
            ) : null}
            <aside className="project-content-sidebar">
              <ProjectRoster project={p} owner={isOwner && !p.studioId} selected={bookingId} />
              {workspace.data && <BookingProgress workspace={workspace.data} now={now} />}
              <ProjectMembers
                canBook={isOwner && !p.studioId && !p.pendingPhotographers && !p.rosterLockedAt}
                locked={Boolean(p.rosterLockedAt)}
                key={`${id}-details`}
                projectId={id}
                canManage={isOwner}
                compact
              />
            </aside>
          </>
        ) : null}
        {selected === 'photos' && bookingId ? (
          <BookingDetails key={bookingId} id={bookingId} inProject photosOnly />
        ) : null}
        {selected === 'settings' ? (
          <>
            {isOwner && (
              <ProjectMembers
                canBook={isOwner && !p.studioId && !p.pendingPhotographers && !p.rosterLockedAt}
                locked={Boolean(p.rosterLockedAt)}
                key={`${id}-settings`}
                projectId={id}
                canManage
              />
            )}
            <section className="panel">
              <h2>{p.archived ? t.project.restore : t.project.archive}</h2>
              <p className="muted">
                {p.archived ? t.project.restoreDescription : t.project.archiveDescription}
              </p>
              <ProjectArchiveAction id={id} title={p.title} archived={Boolean(p.archived)} />
            </section>
            {!isOwner && !personalRemoval && !(p.archived || p.bookingStatus === 'completed') ? (
              <section className="panel">
                <h2>{roleLabel}</h2>
                <p className="muted">{t.project.readOnlySettings}</p>
              </section>
            ) : !(p.archived || p.bookingStatus === 'completed') ? (
              <section className="panel">
                <h2>{personalRemoval ? roleLabel : deleteLabel}</h2>
                <p className="muted">{deleteHint}</p>
                <Action
                  disabled={!canDelete}
                  onClick={() => {
                    remove.reset();
                    setDeleteOpen(true);
                  }}
                >
                  {deleteLabel}
                </Action>
              </section>
            ) : null}
          </>
        ) : null}
      </div>
      {deleteOpen && canDelete && selected === 'settings' ? (
        <Modal
          className="project-archive-dialog"
          title={deleteLabel}
          closeDisabled={remove.isPending}
          onClose={() => {
            if (!remove.isPending) setDeleteOpen(false);
          }}
        >
          <p>
            <strong>
              <bdi>{p.title}</bdi>
            </strong>
          </p>
          <p>{localRemoval ? t.project.removeFromListHint : t.project.deleteConfirm}</p>
          <Feedback error={remove.error} />
          <div className="project-archive-actions">
            <Action secondary disabled={remove.isPending} onClick={() => setDeleteOpen(false)}>
              {t.cancel}
            </Action>
            <Action
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () =>
                    navigate(studioId ? `/studio/${studioId}?tab=projects` : '/projects', {
                      replace: true,
                    }),
                })
              }
              pending={remove.isPending}
            >
              {deleteLabel}
            </Action>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
