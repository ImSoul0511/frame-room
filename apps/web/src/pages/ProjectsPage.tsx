import type { Studio } from '../lib/types';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { projectInputSchema, type CreativeProject } from '@frameroom/shared';
import { dateTime, post } from '../lib/api';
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
  QueryState,
  Select,
  Status,
} from '../components/ui';
import '../features/projects/projects-list.css';

export function ProjectsPage() {
  const t = useStrings();
  const { language } = useLanguage();
  const projects = useApi<CreativeProject[]>('/v1/creative-projects', true, 30000);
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
      <header className="projects-heading">
        <h1>{t.project.title}</h1>
        <button
          type="button"
          className="project-create-button"
          disabled={create.isPending}
          aria-busy={create.isPending}
          onClick={() => setOpen(true)}
        >
          <span aria-hidden="true">+</span>
          {t.project.new}
        </button>
      </header>
      <QueryState
        query={projects}
        empty={projects.data?.length === 0}
        emptyMessage={t.project.empty}
      />
      {invitations?.length ? (
        <section className="sent-invitations" aria-labelledby="sent-invitations-heading">
          <h2 id="sent-invitations-heading">{t.booking.sentInvitations}</h2>
          <ul className="projects-list">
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
        <div className="projects-list">
          <div className="project-list-columns" aria-hidden="true">
            <span>{t.project.name}</span>
            <span>{t.workspaceUi.projectOwner}</span>
            <span>{t.project.updated}</span>
          </div>
          <ul role="list">
            {projects.data?.map((p) => {
              const pending = isOptimisticId(p.id);
              const updated = Date.parse(p.updatedAt);
              return (
                <li key={p.id}>
                  <Link
                    className="project-list-link"
                    to={`/projects/${p.id}`}
                    aria-disabled={pending}
                    tabIndex={pending ? -1 : undefined}
                  >
                    <div className="project-list-details">
                      <span className="project-list-icon" aria-hidden="true">
                        <svg width="21" height="21" viewBox="0 0 24 24" fill="none">
                          <path
                            d="M3.5 7V6a2 2 0 0 1 2-2H9l2 2h7.5a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7Zm0 2h17"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                      <div className="project-list-copy">
                        <h2>{p.title}</h2>
                        {p.idea && <p>{p.idea}</p>}
                      </div>
                    </div>
                    <div className="project-list-owner">
                      <span>
                        {p.studioName ?? (p.studioId ? t.nav.studio : t.messaging.personal)}
                      </span>
                      {p.serviceStudioName && (
                        <small>
                          {t.workspaceUi.fulfilledBy} · {p.serviceStudioName}
                        </small>
                      )}
                    </div>
                    {Number.isFinite(updated) && (
                      <time className="project-list-updated" dateTime={p.updatedAt}>
                        {dateFormat.format(updated)}
                      </time>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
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
