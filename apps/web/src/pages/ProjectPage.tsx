import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { CreativeProject } from '@frameroom/shared';
import { api } from '../lib/api';
import { useApi, useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { Action, Feedback, Modal, PageHeading, QueryState } from '../components/ui';
import { ProjectMembers } from '../features/projects/ProjectMembers';
import { ProjectChatButton } from '../features/projects/ProjectChatButton';
import { projectMessagesUrl } from '../features/messaging/inbox-data';
import { BookingDetails } from './BookingsPage';
import '../features/projects/project-workspace.css';

export function ProjectPage() {
  const t = useStrings();
  const { session } = useAuth();
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const project = useApi<CreativeProject>(`/v1/creative-projects/${id}`);
  const [params, setParams] = useSearchParams();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const remove = useTask(async () => {
    await api(`/v1/creative-projects/${id}`, { method: 'DELETE' });
    navigate('/projects');
  });
  if (!project.data) return <QueryState query={project} />;
  const p = project.data;
  const isOwner = p.canManageProject ?? p.ownerId === session?.user.id;
  const canAccessBooking = Boolean(p.bookingId && (p.canAccessBooking ?? isOwner));
  const tabs = (['details', 'photos', 'settings'] as const).filter(
    (key) => key === 'details' || (key === 'settings' ? isOwner : canAccessBooking),
  );
  const selected = tabs.find((key) => key === params.get('tab')) ?? 'details';
  if (params.get('tab') === 'messages' && canAccessBooking)
    return <Navigate replace to={projectMessagesUrl(id)} />;
  return (
    <div className="project-workspace">
      <PageHeading
        title={p.title}
        action={
          canAccessBooking ? (
            <ProjectChatButton projectId={id} />
          ) : isOwner && !p.bookingId && !p.studioId ? (
            <Link className="button-link dark" to={`/explore?project=${id}`}>
              {t.project.findProvider}
            </Link>
          ) : undefined
        }
      />
      <div className="row wrap">
        <span>
          {t.workspaceUi.projectOwner} · {p.studioName ?? t.messaging.personal}
        </span>
        {p.serviceStudioName && (
          <span>
            {t.workspaceUi.fulfilledBy} · {p.serviceStudioName}
          </span>
        )}
        {p.groupId && (
          <Link className="button-link" to={`/messages?conversation=${p.groupId}`}>
            {t.workspaceUi.projectGroup}
          </Link>
        )}
      </div>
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
            <div className="project-content-main">
              {p.idea ? (
                <section className="panel">
                  <h2>{t.workspaceUi.notes}</h2>
                  <p className="project-description">{p.idea}</p>
                </section>
              ) : null}
              {canAccessBooking && p.bookingId ? (
                <BookingDetails key={p.bookingId} id={p.bookingId} inProject />
              ) : null}
            </div>
            <ProjectMembers key={`${id}-details`} projectId={id} canManage={isOwner} compact />
          </>
        ) : null}
        {selected === 'photos' && p.bookingId ? (
          <BookingDetails key={p.bookingId} id={p.bookingId} inProject photosOnly />
        ) : null}
        {selected === 'settings' ? (
          <>
            <ProjectMembers key={`${id}-settings`} projectId={id} canManage />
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
            <Action onClick={() => remove.mutate()} pending={remove.isPending}>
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
