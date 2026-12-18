import type { Studio } from '../lib/types';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { projectInputSchema, type CreativeProject } from '@frameroom/shared';
import type { ProjectInvitation } from '@frameroom/shared';
import { dateTime, post, patch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { bookingStatusLabel } from '../features/booking/booking-status';
import {
  belongsToStudio,
  projectRole,
  sortProjects,
  needsAction,
} from '../features/projects/project-list';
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

export function ProjectsPage({ studio }: { studio?: Studio }) {
  const t = useStrings();
  const { language } = useLanguage();
  const [params, setParams] = useSearchParams();
  const archived = params.get('archived') === 'true';
  const showInvites = !studio && !archived && params.get('tab') === 'invitations';
  const filters = new URLSearchParams();
  if (studio) filters.set('studioId', studio.id);
  if (archived) filters.set('archived', 'true');
  const projects = useApi<CreativeProject[]>(
    `/v1/creative-projects${filters.size ? '?' + filters : ''}`,
    true,
    30000,
  );
  const incoming = useApi<ProjectInvitation[]>('/v1/me/project-invitations', !studio, 30000);
  const client = useQueryClient();
  const { session, profile } = useAuth();
  const target = showInvites ? params.get('invitation') : null;
  const selectedInvite = incoming.data?.find((i) => i.id === target)?.id;
  const refreshInvites = incoming.refetch;
  useEffect(() => {
    if (showInvites) void refreshInvites({ cancelRefetch: false });
  }, [showInvites, target, refreshInvites]);
  useEffect(() => {
    if (!selectedInvite) return;
    const card = document.getElementById('invitation-' + selectedInvite);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'nearest' });
  }, [selectedInvite]);
  const respond = useTask(async ({ id, accept }: { id: string; accept: boolean }) => {
    await patch('/v1/me/project-invitations/' + id, { accept });
    await Promise.all([
      incoming.refetch(),
      projects.refetch(),
      client.invalidateQueries({
        queryKey: ['api', session?.user.id],
        predicate: ({ queryKey }) => String(queryKey[2]).startsWith('/v1/me/notifications'),
      }),
    ]);
  });
  const [order, setOrder] = useState('updated');
  const visible = (projects.data ?? []).filter((p) => !studio || belongsToStudio(p, studio.id));
  const sorted = sortProjects(visible, order, language, projects.dataUpdatedAt);
  const invitations = visible.flatMap(({ id, title, ownerId, projectBookings, sentInvitation }) =>
    projectBookings && ownerId === session?.user.id
      ? projectBookings
          .filter((b) => b.status === 'pending')
          .map((b) => ({
            id,
            title,
            booking: b.id,
            recipientName: b.name,
            serviceName: b.serviceName,
            scheduledStart: b.scheduledStart,
          }))
      : sentInvitation
        ? [{ id, title, booking: '', ...sentInvitation }]
        : [],
  );
  const studios = useApi<Studio[]>(
    '/v1/me/studios',
    !studio && Boolean(profile?.roles.includes('studio_manager')),
  );
  const managed = (studios.data ?? []).filter((s) => s.role === 'manager');
  const [studioId, setStudioId] = useState(studio?.id ?? '');
  const canCreate = !studio || studio.role === 'manager';
  const projectPath = (id: string) =>
    studio ? `/studio/${studio.id}/projects/${id}` : `/projects/${id}`;
  const showArchive = (show: boolean) =>
    setParams({
      ...(studio && { tab: 'projects' }),
      ...(show && { archived: 'true' }),
    });
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [idea, setIdea] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ title?: string; idea?: string }>({});
  const navigate = useNavigate();
  const dateFormat = new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-GB', {
    dateStyle: 'medium',
  });
  const create = useTask(
    async () => {
      return post<CreativeProject>('/v1/creative-projects', {
        title,
        idea,
        ...(studioId && { studioId }),
      });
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
          canCreate && (
            <Action pending={create.isPending} onClick={() => setOpen(true)}>
              {t.project.new}
            </Action>
          )
        }
      />
      <div className="tabs" role="group" aria-label={t.project.title}>
        <button
          type="button"
          aria-pressed={!archived && !showInvites}
          onClick={() => showArchive(false)}
        >
          {t.project.current}
        </button>
        {!studio && (
          <button
            type="button"
            aria-pressed={showInvites}
            onClick={() => setParams({ tab: 'invitations' })}
          >
            {t.project.invitations}
            {incoming.data?.length ? (
              <span className="project-invite-count">{incoming.data.length}</span>
            ) : null}
          </button>
        )}
        <button type="button" aria-pressed={archived} onClick={() => showArchive(true)}>
          {t.project.archived}
        </button>
      </div>
      {showInvites ? (
        <section className="sent-invitations project-invites">
          <h2>{t.workspaceUi.projectInvitation}</h2>
          <QueryState query={incoming} />
          <Feedback error={respond.error} />
          {incoming.isSuccess && !incoming.data.length && (
            <p className="muted">{t.project.noInvitations}</p>
          )}
          {incoming.data?.length ? (
            <ul>
              {incoming.data.map((i) => (
                <li
                  key={i.id}
                  id={'invitation-' + i.id}
                  data-target={target === i.id || undefined}
                  tabIndex={-1}
                  aria-label={i.title}
                >
                  <div>
                    <strong>{i.title}</strong>
                    <p>
                      {t.project.invitedBy} {i.inviter}
                      {i.studioName && (
                        <strong>
                          {' '}
                          · {t.project.representing} {i.studioName}
                        </strong>
                      )}
                    </p>
                    {i.locked && <p>{t.errors.roster_locked}</p>}
                  </div>
                  <div className="row wrap">
                    <Action
                      disabled={respond.isPending || i.locked}
                      onClick={() => respond.mutate({ id: i.id, accept: true })}
                    >
                      {t.project.joinProject}
                    </Action>
                    <Action
                      secondary
                      disabled={respond.isPending}
                      onClick={() => respond.mutate({ id: i.id, accept: false })}
                    >
                      {t.project.declineInvite}
                    </Action>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : (
        <QueryState query={projects} />
      )}
      {!showInvites && projects.isSuccess && visible.length === 0 && (
        <section className="projects-empty">
          <h2>{archived ? t.project.emptyArchive : t.project.empty}</h2>
          <p>{archived ? t.project.archiveHint : t.project.emptyHint}</p>
          {!archived && !studio && (
            <Link className="button-link" to="/inspiration">
              {t.design.browsePhotos}
            </Link>
          )}
        </section>
      )}
      {!showInvites && invitations.length ? (
        <section className="sent-invitations" aria-labelledby="sent-invitations-heading">
          <h2 id="sent-invitations-heading">{t.booking.sentInvitations}</h2>
          <ul>
            {invitations.map(
              ({ id, title, booking, serviceName, recipientName, scheduledStart }) => (
                <li key={booking || id}>
                  <div>
                    <Link to={projectPath(id) + (booking ? '?booking=' + booking : '')}>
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
                      <Link
                        className="button-link"
                        to={`${projectPath(id)}?invitation=edit${booking ? '&booking=' + booking : ''}`}
                      >
                        {t.booking.editInvitation}
                      </Link>
                      <Link
                        className="text-button"
                        to={`${projectPath(id)}?invitation=withdraw${booking ? '&booking=' + booking : ''}`}
                      >
                        {t.booking.withdrawInvitation}
                      </Link>
                    </div>
                  )}
                </li>
              ),
            )}
          </ul>
        </section>
      ) : null}
      {!showInvites && visible.length > 0 && (
        <section className="projects-list">
          <div className="projects-toolbar">
            <h2>
              {archived ? t.project.archived : t.project.all} <span>({visible.length})</span>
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
                    to={projectPath(p.id)}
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
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {open && canCreate ? (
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
                  idea: fields.idea ? t.project.ideaTooLong : undefined,
                });
                return;
              }
              setFieldErrors({});
              create.mutate(undefined, {
                onSuccess: (p) =>
                  navigate(studioId ? `/studio/${studioId}/projects/${p.id}` : projectPath(p.id)),
              });
            }}
          >
            {!studio && managed.length > 0 && (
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
