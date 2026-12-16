import type { Studio } from '../lib/types';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { projectInputSchema, type CreativeProject } from '@frameroom/shared';
import { dateTime, post } from '../lib/api';
import { useAuth } from '../lib/auth';
import { bookingStatusLabel } from '../features/booking/booking-status';
import { projectRole, sortProjects, needsAction } from '../features/projects/project-list';
import { ProjectArchiveAction } from '../features/projects/ProjectArchiveAction';
import { SHOOT_TIME_ZONE } from '../features/booking/booking-schedule';
import { useApi, useTask } from '../lib/hooks';
import { useLanguage, useStrings } from '../lib/i18n';
import { isOptimisticId } from '../lib/optimistic-cache';
import {
  Action,
  Area,
  Feedback,
  Field,
  Form,
  Modal,
  PageHeading,
  QueryState,
  Select,
  Status,
} from '../components/ui';
import { LeafBranch } from '../components/LeafBranch';
import '../features/projects/projects-list.css';

export function ProjectsPage() {
  const t = useStrings();
  const { language } = useLanguage();
  const [params, setParams] = useSearchParams();
  const archived = params.get('archived') === 'true';
  const projects = useApi<CreativeProject[]>(
    archived ? '/v1/creative-projects?archived=true' : '/v1/creative-projects',
    true,
    30000,
  );
  const { session } = useAuth();
  const [order, setOrder] = useState('updated');
  const sorted = sortProjects(projects.data ?? [], order, language, projects.dataUpdatedAt);
  const invitations = projects.data?.flatMap(({ id, title, sentInvitation }) =>
    sentInvitation ? [{ id, title, ...sentInvitation }] : [],
  );
  const studios = useApi<Studio[]>('/v1/me/studios');
  const managed = (studios.data ?? []).filter((s) => s.role === 'manager');
  const [studioId, setStudioId] = useState('');
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [idea, setIdea] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ title?: string; idea?: string }>({});
  const navigate = useNavigate();
  const dateFormat = new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-US', {
    dateStyle: 'medium',
  });
  const create = useTask(
    async () => {
      const p = await post<CreativeProject>('/v1/creative-projects', {
        title,
        idea,
        ...(studioId && { studioId }),
      });
      navigate(`/projects/${p.id}`);
    },
    { onMutate: () => setOpen(false), onError: () => setOpen(true) },
  );
  return (
    <div className="projects-index">
      <PageHeading
        title={t.project.title}
        subtitle={t.project.subtitle}
        artwork={<LeafBranch className="project-branch" />}
        action={
          <Action pending={create.isPending} onClick={() => setOpen(true)}>
            {t.project.new}
          </Action>
        }
      />
      <div className="tabs" role="group" aria-label={t.project.title}>
        <button type="button" aria-pressed={!archived} onClick={() => setParams({})}>
          {t.project.current}
        </button>
        <button
          type="button"
          aria-pressed={archived}
          onClick={() => setParams({ archived: 'true' })}
        >
          {t.project.archived}
        </button>
      </div>
      <QueryState query={projects} />
      {projects.isSuccess && projects.data.length === 0 && (
        <section className="projects-empty">
          <h2>{archived ? t.project.emptyArchive : t.project.empty}</h2>
          <p>{archived ? t.project.archiveHint : t.project.emptyHint}</p>
          {!archived && (
            <Link className="button-link" to="/inspiration">
              {t.design.browsePhotos}
            </Link>
          )}
        </section>
      )}
      {invitations?.length ? (
        <section className="sent-invitations" aria-labelledby="sent-invitations-heading">
          <h2 id="sent-invitations-heading">{t.booking.sentInvitations}</h2>
          <ul>
            {invitations.map(({ id, title, serviceName, recipientName, scheduledStart }) => (
              <li key={id}>
                <div>
                  <Link to={`/projects/${id}`}>
                    <strong>{title}</strong>
                  </Link>
                  <p>{[recipientName, serviceName].filter(Boolean).join(' · ')}</p>
                  <time dateTime={scheduledStart}>
                    {dateTime(scheduledStart, language, SHOOT_TIME_ZONE)}
                  </time>
                </div>
                <Status status="pending" />
                {Date.parse(scheduledStart) > projects.dataUpdatedAt && (
                  <div className="row wrap">
                    <Link className="button-link" to={`/projects/${id}?invitation=edit`}>
                      {t.booking.editInvitation}
                    </Link>
                    <Link className="text-button" to={`/projects/${id}?invitation=withdraw`}>
                      {t.booking.withdrawInvitation}
                    </Link>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {Boolean(projects.data?.length) && (
        <section className="projects-list">
          <div className="projects-toolbar">
            <h2>
              {archived ? t.project.archived : t.project.all} <span>({projects.data?.length})</span>
            </h2>
            <Select label={t.discovery.sort} value={order} onChange={setOrder}>
              <option value="updated">{t.workspaceUi.recentFirst}</option>
              <option value="action">{t.workspaceUi.actionFirst}</option>
              <option value="shoot">{t.workspaceUi.shootFirst}</option>
              <option value="name">{t.discovery.name}</option>
            </Select>
          </div>
          <ul role="list">
            {sorted.map((p) => {
              const pending = isOptimisticId(p.id);
              const updated = Date.parse(p.updatedAt);
              return (
                <li key={p.id}>
                  <Link
                    className="project-list-link"
                    data-action={needsAction(p, projects.dataUpdatedAt) || undefined}
                    to={`/projects/${p.id}`}
                    aria-disabled={pending}
                    tabIndex={pending ? -1 : undefined}
                  >
                    <div className="project-list-owner">
                      <svg
                        aria-hidden="true"
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinejoin="round"
                      >
                        <path d="M3 7V6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 2h18" />
                      </svg>
                      <span>
                        {p.bookingId
                          ? projectRole(t, p, session?.user.id)
                          : (p.studioName ?? (p.studioId ? t.nav.studio : t.messaging.personal))}
                      </span>
                    </div>
                    <h3>{p.title}</h3>
                    {p.bookingStatus && (
                      <Status
                        status={p.bookingStatus}
                        label={
                          p.sampleAction
                            ? p.bookingRole === 'client'
                              ? t.workspaceUi.samplePending
                              : t.workspaceUi.sampleReady
                            : bookingStatusLabel(
                                t,
                                { status: p.bookingStatus, proofingStage: p.proofingStage },
                                p.bookingRole === 'client',
                              )
                        }
                      />
                    )}
                    {p.scheduledStart &&
                      ['pending', 'confirmed'].includes(p.bookingStatus ?? '') && (
                        <small>
                          <time dateTime={p.scheduledStart}>
                            {dateTime(p.scheduledStart, language, SHOOT_TIME_ZONE)}
                          </time>
                        </small>
                      )}
                    {p.idea && <p>{p.idea}</p>}
                    {p.serviceStudioName && (
                      <small>
                        {t.workspaceUi.fulfilledBy} · {p.serviceStudioName}
                      </small>
                    )}
                    <div className="project-list-footer">
                      {pending
                        ? t.pending
                        : Number.isFinite(updated) && (
                            <time dateTime={p.updatedAt}>
                              {t.project.updated} · {dateFormat.format(updated)}
                            </time>
                          )}
                      <span aria-hidden="true">→</span>
                    </div>
                  </Link>
                  {archived && <ProjectArchiveAction id={p.id} archived />}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {open ? (
        <Modal title={t.project.new} onClose={() => setOpen(false)}>
          <Form
            noValidate
            onSubmit={() => {
              if (create.isPending) return;
              const result = projectInputSchema.safeParse({ title, idea });
              if (!result.success) {
                const fields = result.error.flatten().fieldErrors;
                setFieldErrors({
                  title: fields.title
                    ? title.trim()
                      ? t.project.nameTooLong
                      : t.project.nameRequired
                    : undefined,
                  idea: fields.idea
                    ? idea.trim()
                      ? t.project.ideaTooLong
                      : t.project.ideaRequired
                    : undefined,
                });
                return;
              }
              setFieldErrors({});
              create.mutate();
            }}
          >
            {managed.length > 0 && (
              <Select label={t.workspaceUi.projectOwner} value={studioId} onChange={setStudioId}>
                <option value="">{t.messaging.personal}</option>
                {managed.map((studio) => (
                  <option key={studio.id} value={studio.id}>
                    {studio.name}
                  </option>
                ))}
              </Select>
            )}
            <Field
              label={t.project.name}
              value={title}
              onChange={(value) => {
                setTitle(value);
                setFieldErrors((errors) => ({ ...errors, title: undefined }));
              }}
              required
              error={fieldErrors.title}
            />
            <Area
              label={t.project.idea}
              value={idea}
              onChange={(value) => {
                setIdea(value);
                setFieldErrors((errors) => ({ ...errors, idea: undefined }));
              }}
              placeholder={t.project.placeholder}
              required
              error={fieldErrors.idea}
            />
            <Feedback error={create.error} />
            <Action type="submit" pending={create.isPending}>
              {t.project.create}
            </Action>
          </Form>
        </Modal>
      ) : null}
    </div>
  );
}
export { ProjectPage } from './ProjectPage';
