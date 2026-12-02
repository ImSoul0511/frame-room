import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { CreativeProject } from '@frameroom/shared';
import { api } from '../lib/api';
import { useApi, useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { Action, Feedback, Modal, PageHeading, QueryState } from '../components/ui';
import { ProjectMembers } from '../features/projects/ProjectMembers';

export function ProjectPage() {
  const t = useStrings();
  const { session } = useAuth();
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const project = useApi<CreativeProject>(`/v1/creative-projects/${id}`);
  const [tab, setTab] = useState<'details' | 'settings'>('details');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const remove = useTask(async () => {
    await api(`/v1/creative-projects/${id}`, { method: 'DELETE' });
    navigate('/projects');
  });
  if (!project.data) return <QueryState query={project} />;
  const p = project.data;
  const isOwner = p.ownerId === session?.user.id;
  const selected = isOwner ? tab : 'details';
  return (
    <>
      <PageHeading
        title={p.title}
        action={
          isOwner ? (
            <Link
              className="button-link dark"
              to={p.bookingId ? `/bookings/${p.bookingId}` : `/explore?project=${id}`}
            >
              {p.bookingId ? t.project.booking : t.project.findProvider} ↗
            </Link>
          ) : undefined
        }
      />
      {isOwner ? (
        <div className="tabs" role="tablist" aria-label={t.project.title}>
          {(['details', 'settings'] as const).map((key) => (
            <button
              key={key}
              id={`project-tab-${key}`}
              role="tab"
              aria-controls={`project-panel-${key}`}
              aria-selected={selected === key}
              onClick={() => setTab(key)}
            >
              {t.project[key]}
            </button>
          ))}
        </div>
      ) : null}
      <div
        className="narrow-page project-content"
        id={`project-panel-${selected}`}
        role={isOwner ? 'tabpanel' : undefined}
        aria-labelledby={isOwner ? `project-tab-${selected}` : undefined}
      >
        {selected === 'details' ? (
          <section className="panel">
            <h2>{t.project.details}</h2>
            <p className="project-description">{p.idea}</p>
          </section>
        ) : null}
        <ProjectMembers
          key={`${id}-${selected}`}
          projectId={id}
          canManage={selected === 'settings' && isOwner}
        />
        {selected === 'settings' ? (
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
    </>
  );
}
