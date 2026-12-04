import type { Studio } from '../lib/types';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { projectInputSchema, type CreativeProject } from '@frameroom/shared';
import { post } from '../lib/api';
import { useApi, useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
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
} from '../components/ui';
import { Botanical } from '../components/Botanical';

export function ProjectsPage() {
  const t = useStrings();
  const projects = useApi<CreativeProject[]>('/v1/creative-projects');
  const studios = useApi<Studio[]>('/v1/me/studios');
  const managed = (studios.data ?? []).filter((s) => s.role === 'manager');
  const [studioId, setStudioId] = useState('');
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [idea, setIdea] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ title?: string; idea?: string }>({});
  const navigate = useNavigate();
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
    <>
      <PageHeading
        title={t.project.title}
        subtitle={t.project.subtitle}
        action={
          <Action pending={create.isPending} onClick={() => setOpen(true)}>
            {t.project.new}
          </Action>
        }
      />
      <QueryState query={projects} empty={projects.data?.length === 0} />
      <div className="project-grid">
        {projects.data?.map((p, i) => (
          <Link
            className="project-card"
            key={p.id}
            to={`/projects/${p.id}`}
            aria-disabled={isOptimisticId(p.id)}
            tabIndex={isOptimisticId(p.id) ? -1 : undefined}
          >
            <div className={`project-art art-${i % 3}`}>
              <Botanical />
            </div>
            <div className="project-card-body">
              <span className="eyebrow">{t.project.overview}</span>
              <small>{p.studioName ?? (p.studioId ? t.nav.studio : t.messaging.personal)}</small>
              {p.serviceStudioName && (
                <small>
                  {t.workspaceUi.fulfilledBy} · {p.serviceStudioName}
                </small>
              )}
              <h2>{p.title}</h2>
              <p>{p.idea}</p>
            </div>
          </Link>
        ))}
      </div>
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
    </>
  );
}
export { ProjectPage } from './ProjectPage';
