import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { CreativeProject } from '@frameroom/shared';
import { api } from '../lib/api';
import { useApi, useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { Action, Feedback, Modal, QueryState } from '../components/ui';
import { belongsToStudio, projectRole } from '../features/projects/project-list';
import { ProjectMembers } from '../features/projects/ProjectMembers';
import { ProjectArchiveAction } from '../features/projects/ProjectArchiveAction';
import { ProjectHeader } from '../features/projects/ProjectHeader';
import { useBookingWorkspace } from '../features/booking/use-booking-workspace';
import { projectMessagesUrl } from '../features/messaging/inbox-data';
import { BookingDetails } from './BookingsPage';
import '../features/projects/project-workspace.css';

export function ProjectPage() {
  const t = useStrings();
  const { session } = useAuth();
  const navigate = useNavigate();
  const { id = '', studioId } = useParams();
  const project = useApi<CreativeProject>(
    `/v1/creative-projects/${id}${studioId ? '?studioId=' + studioId : ''}`,
  );
  const [params, setParams] = useSearchParams();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const remove = useTask(() => api(`/v1/creative-projects/${id}`, { method: 'DELETE' }));
  const p = project.data;
  const inScope = !studioId || (p && belongsToStudio(p, studioId));
  const isOwner = p ? (p.canManageProject ?? p.ownerId === session?.user.id) : false;
  const bookingId =
    inScope && p && (p.canAccessBooking ?? isOwner) ? (p.bookingId ?? undefined) : undefined;
  const tabs = (['details', 'photos', 'settings'] as const).filter(
    (key) => key === 'details' || (key === 'settings' ? isOwner : Boolean(bookingId)),
  );
  const selected = tabs.find((key) => key === params.get('tab')) ?? 'details';
  const workspace = useBookingWorkspace(
    params.get('tab') === 'messages' ? undefined : bookingId,
    selected !== 'photos',
    selected === 'settings' ? 30_000 : undefined,
  );
  if (!p || project.isError) return <QueryState query={project} />;
  if (!inScope) return <p role="alert">{t.errors.not_found}</p>;
  if (params.get('tab') === 'messages' && bookingId)
    return <Navigate replace to={projectMessagesUrl(id, studioId)} />;
  return (
    <div className="project-workspace">
      <ProjectHeader
        project={p}
        workspace={workspace.data}
        role={projectRole(t, p, session?.user.id)}
        action={
          isOwner && !p.bookingId && !p.studioId ? (
            <Link className="button-link dark" to={`/explore?project=${id}`}>
              {t.project.findProvider}
            </Link>
          ) : undefined
        }
      />
      {studioId && bookingId && (
        <nav className="row wrap booking-project-links" aria-label={t.booking.project}>
          <Link to={`/studio/${studioId}/bookings/${bookingId}`}>{t.messaging.viewBooking}</Link>
          {workspace.data?.room && (
            <Link to={projectMessagesUrl(id, studioId)}>{t.project.messages}</Link>
          )}
        </nav>
      )}
      {p.groupId && (!studioId || p.studioId === studioId) && (
        <Link
          className="button-link project-group-link"
          to={
            studioId
              ? `/studio/${studioId}?tab=messages&conversation=${p.groupId}`
              : `/messages?conversation=${p.groupId}`
          }
        >
          {t.workspaceUi.projectGroup}
        </Link>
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
              onClick={() => setParams(key === 'details' ? {} : { tab: key })}
            >
              {key === 'photos' ? t.workspaceUi.projectPhotos : t.project[key]}
            </button>
          ))}
        </div>
      ) : null}
      <div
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
            <ProjectMembers key={`${id}-details`} projectId={id} canManage={isOwner} compact />
          </>
        ) : null}
        {selected === 'photos' && p.bookingId ? (
          <BookingDetails key={p.bookingId} id={p.bookingId} inProject photosOnly />
        ) : null}
        {selected === 'settings' ? (
          <>
            <ProjectMembers key={`${id}-settings`} projectId={id} canManage />
            {p.archived || p.bookingStatus === 'completed' ? (
              <section className="panel">
                <h2>{p.archived ? t.project.restore : t.project.archive}</h2>
                <p className="muted">
                  {p.archived ? t.project.restoreDescription : t.project.archiveDescription}
                </p>
                <ProjectArchiveAction id={id} archived={Boolean(p.archived)} />
              </section>
            ) : (
              <section className="panel">
                <h2>{t.project.deleteProject}</h2>
                <p className="muted">
                  {p.bookingId ? t.project.deleteBooked : t.project.deleteDescription}
                </p>
                <Action
                  disabled={Boolean(p.bookingId)}
                  onClick={() => {
                    remove.reset();
                    setDeleteOpen(true);
                  }}
                >
                  {t.project.deleteProject}
                </Action>
              </section>
            )}
          </>
        ) : null}
      </div>
      {deleteOpen && isOwner ? (
        <Modal
          title={t.project.deleteProject}
          onClose={() => {
            if (!remove.isPending) setDeleteOpen(false);
          }}
        >
          <p>{t.project.deleteConfirm}</p>
          <Feedback error={remove.error} />
          <div className="row wrap">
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
              {t.project.deleteProject}
            </Action>
            <Action secondary disabled={remove.isPending} onClick={() => setDeleteOpen(false)}>
              {t.cancel}
            </Action>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
