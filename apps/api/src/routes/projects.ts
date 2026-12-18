import {
  artifactSchema,
  idSchema,
  projectArchiveSchema,
  projectInputSchema,
  projectMemberCandidateSchema,
  projectMemberInputSchema,
  projectMemberSearchInputSchema,
  projectMemberSchema,
  projectInvitationSchema,
  type ProjectInvitation,
  projectPatchSchema,
  projectSchema,
} from '@frameroom/shared';
import { z } from 'zod';
import { defineRoute, type ApiModule } from '../plugins/route.js';
import { MediaService } from '../services/media.js';
import * as repo from '../repositories/projects.js';
import { deleteProject, patchProject, setProjectArchived } from '../services/projects.js';
import { access } from '../services/access.js';
import {
  addProjectMember,
  answerInvitation,
  listProjectMembers,
  removeProjectStudio,
  removeProjectMember,
  searchProjectMemberCandidates,
} from '../services/project-members.js';

export const projectsModule: ApiModule = {
  name: 'projects',
  register(app, deps) {
    const media = new MediaService(deps.env);
    const params = z.object({ id: idSchema });
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/me/project-invitations',
      access: 'verified',
      summary: 'Pending invitations for this account',
      response: z.array(projectInvitationSchema),
      handler: ({ actor, transaction }) =>
        transaction((tx) =>
          tx.rows<ProjectInvitation>(
            `select i.id,c.title,(select name from studios where id=i.studio_id) as studio_name,c.roster_locked_at is not null as locked,p.display_name as inviter from private.project_invitations i join creative_projects c on c.id=i.project_id join profiles p on p.id=i.invited_by where i.user_id=$1 and (i.studio_id is null or private.is_manager(i.studio_id)) and i.response is null and c.deleted_at is null order by i.created_at desc`,
            [actor.id],
          ),
        ),
    });
    defineRoute(app, deps, {
      method: 'PATCH',
      url: '/v1/me/project-invitations/:id',
      access: 'verified',
      summary: 'Accept or decline a personal invitation',
      params,
      body: z.object({ accept: z.boolean() }).strict(),
      response: z.object({ accepted: z.boolean() }),
      errors: [409],
      handler: ({ actor, transaction, params, body }) =>
        transaction((tx) => answerInvitation(tx, actor.id, params.id, body.accept)),
    });
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/creative-projects/:id/members',
      summary: 'List the owner and members of an accessible project.',
      access: 'verified',
      params,
      response: z.array(projectMemberSchema),
      handler: ({ params, transaction }) => transaction((tx) => listProjectMembers(tx, params.id)),
    });
    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/creative-projects/:id/members',
      summary: 'Invite an existing user to an owned project by ID, username or verified email.',
      access: 'verified',
      params,
      body: projectMemberInputSchema,
      response: projectMemberSchema,
      errors: [409],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => addProjectMember(tx, actor.id, params.id, body)),
    });
    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/creative-projects/:id/member-candidates',
      summary:
        'Suggest eligible members by name, username or exact verified email to the project owner.',
      access: 'verified',
      params,
      body: projectMemberSearchInputSchema,
      status: 200,
      response: z.array(projectMemberCandidateSchema),
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => searchProjectMemberCandidates(tx, actor.id, params.id, body.term)),
    });
    defineRoute(app, deps, {
      method: 'DELETE',
      url: '/v1/creative-projects/:id/members/:userId',
      summary: 'Remove a member from an owned project without removing its owner.',
      access: 'verified',
      params: params.extend({ userId: idSchema }),
      response: z.object({ deleted: z.literal(true) }),
      errors: [409],
      handler: ({ actor, params, transaction }) =>
        transaction((tx) => removeProjectMember(tx, actor.id, params.id, params.userId)),
    });
    defineRoute(app, deps, {
      method: 'DELETE',
      url: '/v1/creative-projects/:id/studios/:studioId',
      summary: 'Revoke a studio invitation or remove an accepted studio before booking.',
      access: 'verified',
      params: params.extend({ studioId: idSchema }),
      response: z.object({ deleted: z.literal(true) }),
      errors: [409],
      handler: ({ actor, params, transaction }) =>
        transaction((tx) => removeProjectStudio(tx, actor.id, params.id, params.studioId)),
    });
    defineRoute(app, deps, {
      method: 'PATCH',
      url: '/v1/creative-projects/:id/archive',
      summary: 'Archive a completed project or restore it in the caller’s own list.',
      access: 'verified',
      params,
      body: projectArchiveSchema,
      response: projectArchiveSchema,
      errors: [409],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => setProjectArchived(tx, actor.id, params.id, body.archived)),
    });
    defineRoute(app, deps, {
      method: 'DELETE',
      url: '/v1/creative-projects/:id',
      summary: 'Delete an eligible owned project or remove rejected work from the provider’s list.',
      access: 'verified',
      params,
      response: z.object({ deleted: z.literal(true) }),
      errors: [409],
      handler: ({ actor, params, transaction }) =>
        transaction((tx) => deleteProject(tx, actor.id, params.id)),
    });
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/creative-projects',
      summary: 'List readable current or archived projects, optionally scoped to a studio.',
      access: 'verified',
      query: z.object({
        archived: z.enum(['true', 'false']).optional(),
        studioId: idSchema.optional(),
      }),
      response: z.array(projectSchema),
      handler: ({ transaction, query }) =>
        transaction((tx) => repo.listProjects(tx, query.archived === 'true', query.studioId)),
    });
    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/creative-projects',
      summary: 'Create an owned creative project.',
      access: 'verified',
      body: projectInputSchema,
      response: projectSchema,
      handler: ({ actor, body, transaction }) =>
        transaction((tx) => repo.insertProject(tx, actor.id, body.title, body.idea, body.studioId)),
    });
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/creative-projects/:id',
      summary: 'Read an accessible creative project.',
      access: 'verified',
      params,
      query: z.object({ studioId: idSchema.optional() }),
      response: projectSchema,
      handler: ({ params, transaction, query }) =>
        transaction((tx) => repo.findProject(tx, params.id, false, query.studioId)),
    });
    defineRoute(app, deps, {
      method: 'PATCH',
      url: '/v1/creative-projects/:id',
      summary: 'Update an owned open project and increment its version.',
      access: 'verified',
      params,
      body: projectPatchSchema,
      response: projectSchema,
      errors: [409, 422],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => patchProject(tx, actor.id, params.id, body, media)),
    });
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/creative-projects/:id/references',
      summary: 'Issue five-minute URLs for accessible project references.',
      access: 'verified',
      params,
      response: z.array(z.object({ storagePath: z.string(), url: z.string() })),
      handler: ({ params, transaction }) =>
        transaction(async (tx) => {
          const project = await repo.findProject(tx, params.id);
          return Promise.all(
            project.referencePaths.map(async (path) => ({
              storagePath: path,
              url: await media.url('brief-references', path),
            })),
          );
        }),
    });
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/creative-projects/:id/artifacts',
      summary: 'List accessible project artifacts with five-minute URLs.',
      access: 'verified',
      params,
      response: z.array(artifactSchema),
      handler: ({ params, transaction }) =>
        transaction(async (tx) => {
          await access(tx, 'project', params.id);
          const rows = await tx.rows<z.input<typeof artifactSchema>>(
            'select * from ai_artifacts where project_id=$1 order by created_at desc,id',
            [params.id],
          );
          return Promise.all(
            rows.map(async (row) => ({
              ...row,
              url: await media.url('ai-artifacts', row.storagePath),
            })),
          );
        }),
    });
  },
};
