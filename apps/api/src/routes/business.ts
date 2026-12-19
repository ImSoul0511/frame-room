import type { FastifyInstance } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { z } from 'zod';
import { createUIMessageStreamResponse, toUIMessageStream } from 'ai';
import { v7 as uuidv7 } from 'uuid';
import * as schemas from '@frameroom/shared';
import { inbox, readAll, readOne } from '../repositories/notifications.js';
import type { Transaction } from '../repositories/database.js';
import { authenticateVerified } from '../lib/auth.js';
import { ApiError, requireCondition } from '../lib/errors.js';
import {
  defineRoute,
  type ApiDependencies,
  type ApiModule,
  type RouteMethod,
} from '../plugins/route.js';
import {
  changeSample,
  listSampleBookings,
  sampleAction,
  portfolioSampleSources,
} from '../services/portfolio-samples.js';
import { createPortfolioUploadVerifier } from '../lib/portfolio-upload.js';
import { assertProviderOwnership } from '../services/catalog.js';
import { listIssues, reportIssue, resolveIssue } from '../services/booking-issues.js';
import * as bookings from '../services/bookings.js';
import * as room from '../services/collaboration.js';
import * as conversations from '../services/conversations.js';
import * as moderation from '../services/moderation.js';
import {
  changeAdminRole,
  findAdminCandidates,
  listAdminAccounts,
} from '../services/admin-accounts.js';
import {
  access,
  admin,
  booking,
  manager,
  project,
  providerSide,
  requireAdminRead,
} from '../services/access.js';
import { MediaService, webpFileName } from '../services/media.js';
import { AiService } from '../services/ai.js';
import { enqueue } from '../services/ai-jobs.js';
import { confirmAction } from '../services/ai-actions.js';
import { aiStreamError } from '../services/ai-language.js';

type Context = {
  userId: string;
  params: Record<string, string>;
  query: Record<string, string>;
  requestKey: string;
  language: schemas.Language;
};
export const businessModule: ApiModule = {
  name: 'business',
  register(app, deps) {
    void app.register(async (scope) => {
      await scope.register(rateLimit, {
        max: 120,
        timeWindow: '1 minute',
        errorResponseBuilder: () =>
          new ApiError(429, 'RATE_LIMITED', 'request_limit', 'Too many requests'),
      });
      registerBusiness(scope, deps);
    });
  },
};

const empty = z.object({});
const studioQuery = z.object({ studioId: schemas.idSchema.optional() });
const bookingListQuery = studioQuery.extend({
  studioStatus: z.enum(['pending', 'upcoming']).optional(),
});
const threadQuery = studioQuery.extend({
  project: schemas.idSchema.optional(),
  room: schemas.idSchema.optional(),
});
const workspaceQuery = studioQuery.extend({ view: z.string().optional() });
function scheduleRange(query: Record<string, string>) {
  const { from, to } = z
    .object({ from: z.string().datetime(), to: z.string().datetime() })
    .parse(query);
  const duration = Date.parse(to) - Date.parse(from);
  requireCondition(duration > 0 && duration <= 62 * 86400000, 400, 'invalid_range');
  return [from, to] as const;
}

function registerBusiness(app: FastifyInstance, deps: ApiDependencies) {
  const { db, authenticate, env, openApi } = deps;
  const media = new MediaService(env);
  const ai = new AiService(env, db, media);

  function route<T extends z.ZodTypeAny>(
    method: RouteMethod,
    url: string,
    schema: T,
    handle: (ctx: Context, tx: Transaction, input: z.infer<T>) => Promise<unknown>,
    options: { status?: number; query?: z.ZodTypeAny } = {},
  ) {
    const status = options.status ?? (method === 'POST' ? 201 : 200);
    openApi.add({
      method,
      url,
      summary: `${method} ${url}`,
      isPublic: false,
      status,
      successStatuses: [],
      query: options.query,
      body: method === 'GET' || method === 'DELETE' ? undefined : schema,
      params: z.object(
        Object.fromEntries([...url.matchAll(/:([a-zA-Z]+)/g)].map((m) => [m[1], schemas.idSchema])),
      ),
      response: z.unknown(),
      envelope: true,
      errors: [400, 401, 403, 404, 409, 422, 429, 503],
    });
    app.route({
      method,
      url,
      handler: async (request, reply) => {
        const actor = await authenticateVerified(authenticate, request.headers.authorization);
        const params = (request.params ?? {}) as Record<string, string>;
        for (const value of Object.values(params)) schemas.idSchema.parse(value);
        const context = {
          userId: actor.id,
          params,
          query: (request.query ?? {}) as Record<string, string>,
          requestKey: request.headers['idempotency-key']
            ? schemas.idSchema.parse(request.headers['idempotency-key'])
            : uuidv7(),
          language: schemas.requestLanguage(request.headers['accept-language']),
        };
        const input = schema.parse(request.body ?? {});
        const data = await db.run(
          actor.id,
          (tx) => handle(context, tx, input),
          url.startsWith('/v1/admin/') ? 'administration' : 'business',
        );
        return reply.code(status).send(status === 204 ? undefined : { data });
      },
    });
  }
  route('GET', '/v1/studios/:id/dashboard', empty, async (c, tx) => {
    await manager(tx, c.params.id);
    return {
      stats: await tx.one(
        `select count(*)::int as bookings,count(*) filter(where status='completed')::int as completed,coalesce(sum(total_price) filter(where status='completed'),0)::bigint as completed_value from bookings where studio_id=$1`,
        [c.params.id],
      ),
      upcoming: await tx.rows(
        'select * from bookings where studio_id=$1 and client_id<>auth.uid() and scheduled_end>now() order by scheduled_start limit 20',
        [c.params.id],
      ),
      resources: await tx.rows(
        'select * from studio_resources where studio_id=$1 and deleted_at is null',
        [c.params.id],
      ),
    };
  });
  route('GET', '/v1/studios/:id/schedule', empty, async (c, tx) => {
    const [from, to] = scheduleRange(c.query);
    const membership = await tx.optional<{ role: 'manager' | 'photographer' }>(
      `select m.role from studio_members m join studios s on s.id=m.studio_id
       where m.studio_id=$1 and m.user_id=$2 and s.deleted_at is null`,
      [c.params.id, c.userId],
    );
    requireCondition(membership, 403, 'forbidden');
    const managesStudio = membership.role === 'manager';
    return {
      bookings: await tx.rows(
        `select b.id, b.service_name, b.status, b.scheduled_start, b.scheduled_end,
                p.display_name as client_name
         from bookings b join profiles p on p.id=b.client_id
         where b.studio_id=$1 and b.client_id<>auth.uid() and b.scheduled_end>$2 and b.scheduled_start<$3
           and b.status in ('confirmed','in_progress','proofing','delivered','completed')
           and ($4::boolean or private.provider_side(b.id))
         order by b.scheduled_start,b.id`,
        [c.params.id, from, to, managesStudio],
      ),
      blocks: managesStudio
        ? await tx.rows(
            `select e.id, e.label, e.booking_id, r.name as resource_name,
                lower(e.during) as starts_at, upper(e.during) as ends_at
         from schedule_entries e join studio_resources r on r.id=e.resource_id
         where r.studio_id=$1 and r.deleted_at is null
           and e.during && tstzrange($2,$3,'[)')
         order by lower(e.during),e.id`,
            [c.params.id, from, to],
          )
        : [],
    };
  });
  route('GET', '/v1/creative-projects/:id/messages', empty, async (c, tx) => {
    await project(tx, c.params.id);
    return tx.rows(
      'select id,role,content,created_at from ai_messages where project_id=$1 order by created_at,id',
      [c.params.id],
    );
  });
  route('GET', '/v1/creative-projects/:id/actions', empty, async (c, tx) => {
    await project(tx, c.params.id);
    return tx.rows(
      'select * from ai_actions where project_id=$1 and proposed_for=$2 order by created_at desc',
      [c.params.id, c.userId],
    );
  });
  route(
    'POST',
    '/v1/ai-actions/:id/confirm',
    empty,
    (c, tx) => confirmAction(tx, c.userId, c.params.id),
    { status: 200 },
  );
  route(
    'POST',
    '/v1/ai-actions/:id/reject',
    empty,
    async (c, tx) => {
      const a = await tx.one<{ projectId: string }>(
        'select project_id from ai_actions where id=$1 and proposed_for=$2',
        [c.params.id, c.userId],
      );
      await project(tx, a.projectId);
      return tx.one(
        "update ai_actions set status='rejected' where id=$1 and status='proposed' returning *",
        [c.params.id],
      );
    },
    { status: 200 },
  );
  route('GET', '/v1/creative-projects/:id/ai-jobs', empty, async (c, tx) => {
    await project(tx, c.params.id);
    return tx.rows(
      'select * from ai_jobs where project_id=$1 and user_id=$2 order by created_at desc limit 50',
      [c.params.id, c.userId],
    );
  });
  route(
    'POST',
    '/v1/creative-projects/:id/ai-jobs',
    schemas.jobInputSchema,
    async (c, tx, i) => {
      ai.ready();
      return enqueue(tx, c.userId, c.params.id, i, c.requestKey, c.language);
    },
    { status: 202 },
  );
  route('GET', '/v1/ai-jobs/:id', empty, async (c, tx) => {
    const j = await tx.one<{ projectId: string | null }>(
      'select * from ai_jobs where id=$1 and user_id=$2',
      [c.params.id, c.userId],
    );
    if (j.projectId) await project(tx, j.projectId);
    return j;
  });
  route('GET', '/v1/me/ai-usage', empty, (c, tx) =>
    tx.one(
      "select count(*)::int as requests,coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0)::float as reserved_usd,coalesce(sum(image_count),0)::int as images from ai_usage where user_id=$1 and created_at>=date_trunc('month',now()) and status<>'released'",
      [c.userId],
    ),
  );

  route('GET', '/v1/me/portfolio-bookings', empty, (c, tx) =>
    listSampleBookings(tx, c.userId, schemas.idSchema.optional().parse(c.query.studioId)),
  );
  route(
    'GET',
    '/v1/bookings',
    empty,
    async (c, tx) => {
      const { studioId, studioStatus: filter } = bookingListQuery.parse(c.query);
      if (filter) {
        requireCondition(studioId, 400, 'invalid_request');
        if (filter === 'pending') await manager(tx, studioId);
      }
      const rows = await tx.rows<
        schemas.Booking & {
          serviceSnapshot?: unknown;
          gallery: Parameters<typeof schemas.proofingStage>[1] | null;
        }
      >(
        `select b.*, s.name as studio_name, p.display_name as client_name,
       case when g.id is not null then json_build_object('status',g.status,'round',g.round,
         'approvedRound',g.approved_round,'revisionRequestedAt',g.revision_requested_at) end as gallery
       from bookings b left join studios s on s.id=b.studio_id
       left join galleries g on g.booking_id=b.id and b.status='proofing'
       join profiles p on p.id=b.client_id
       where private.can_read_booking(b.id)
         and ($1::uuid is null or (b.studio_id=$1 and b.client_id<>$2))
         and (not $3::boolean or b.status='pending')
         ${filter === 'upcoming' ? "and b.status='confirmed' and b.scheduled_end>now()" : ''}
       order by b.scheduled_start ${filter ? 'asc' : 'desc'}, b.id limit 100`,
        [studioId ?? null, c.userId, filter === 'pending'],
      );
      return rows.map(({ gallery, ...b }) =>
        gallery
          ? { ...b, proofingStage: schemas.proofingStage(room.proofingTerms(b), gallery) }
          : b,
      );
    },
    { query: bookingListQuery },
  );
  route('POST', '/v1/bookings', schemas.bookingInputSchema, (c, tx, i) =>
    bookings.createBooking(tx, c.userId, i),
  );
  route('POST', '/v1/booking-requests', schemas.initialBookingInputSchema, async (c, tx, i) => {
    for (const path of i.brief.requirements.referencePaths)
      await media.verify('brief-references', path, c.userId);
    return bookings.requestBooking(tx, c.userId, i, c.requestKey);
  });
  route('GET', '/v1/bookings/:id/available-photographers', empty, (c, tx) =>
    bookings.availablePhotographers(
      tx,
      c.params.id,
      c.query.attendance === 'true',
      c.query.confirm === 'true',
    ),
  );
  route('GET', '/v1/bookings/:id/available-resources', empty, (c, tx) =>
    bookings.availableResources(tx, c.params.id),
  );
  const photographerIds = z
    .array(schemas.idSchema)
    .min(1)
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length);
  const resourceIds = z
    .array(schemas.idSchema)
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length)
    .optional();
  route(
    'POST',
    '/v1/bookings/:id/accept',
    z.object({
      version: z.number().int().positive(),
      briefId: schemas.idSchema,
      photographerIds: photographerIds.optional(),
      resourceIds,
    }),
    (c, tx, i) => bookings.acceptBooking(tx, c.params.id, c.userId, i),
    { status: 200 },
  );
  route(
    'POST',
    '/v1/bookings/:id/team',
    z.object({
      photographerIds,
      resourceIds,
      version: z.number().int().positive(),
      reason: z.string().trim().max(1000).default(''),
    }),
    (c, tx, i) => bookings.updateTeam(tx, c.params.id, c.userId, i),
  );
  route('POST', '/v1/bookings/:id/attendance', z.object({ photographerIds }), (c, tx, i) =>
    bookings.recordAttendance(tx, c.params.id, c.userId, i.photographerIds),
  );
  route('POST', '/v1/bookings/:id/assignment', schemas.assignmentInputSchema, (c, tx, i) =>
    bookings.assignPhotographer(tx, c.params.id, c.userId, i),
  );
  route('POST', '/v1/bookings/:id/reassignment', schemas.reassignmentInputSchema, (c, tx, i) =>
    bookings.assignPhotographer(tx, c.params.id, c.userId, i),
  );
  route('POST', '/v1/bookings/:id/cancellation', schemas.bookingReasonSchema, (c, tx, i) =>
    bookings.proposeCancellation(tx, c.params.id, c.userId, i.reason),
  );
  route('PATCH', '/v1/bookings/:id/cancellation', schemas.cancellationResponseSchema, (c, tx, i) =>
    bookings.decideCancellation(tx, c.params.id, c.userId, i.accept),
  );
  route('GET', '/v1/me/notifications', empty, (c, tx) =>
    tx.rows(`${inbox} select * from inbox order by created_at desc,id desc limit 100`, [c.userId]),
  );
  route('GET', '/v1/me/notifications/summary', empty, (c, tx) =>
    tx.one(
      `${inbox} select
        (select count(*)::int from inbox where read_at is null)
          as unread_count,
        coalesce((
          select jsonb_agg(recent order by recent.created_at desc, recent.id desc)
          from (
            select id, booking_id, studio_id, event, due_at, created_at, read_at, project_title, inviter
            from inbox
            order by created_at desc, id desc limit 5
          ) recent
        ), '[]'::jsonb) as items`,
      [c.userId],
    ),
  );
  defineRoute(app, deps, {
    method: 'GET',
    url: '/v1/me/notifications/pages',
    summary: 'List one page of the caller’s notifications.',
    access: 'verified',
    query: z.object({
      page: z.coerce.number().int().min(1).max(10000).default(1),
      pageSize: z.coerce.number().int().min(1).max(50).default(10),
      unread: z.enum(['true', 'false']).default('false'),
    }),
    response: z.object({
      items: z.array(
        z.object({
          id: schemas.idSchema,
          bookingId: schemas.idSchema.nullable(),
          studioId: schemas.idSchema.nullable(),
          event: z.string(),
          projectTitle: z.string().nullish(),
          inviter: z.string().nullish(),
          dueAt: z.string().nullable().optional(),
          createdAt: z.string(),
          readAt: z.string().nullable(),
        }),
      ),
      hasMore: z.boolean(),
    }),
    handler: ({ actor, query, transaction }) =>
      transaction(async (tx) => {
        const rows = await tx.rows<{
          id: string;
          bookingId: string | null;
          studioId: string | null;
          event: string;
          projectTitle: string | null;
          inviter: string | null;
          dueAt: string | null;
          createdAt: string;
          readAt: string | null;
        }>(
          `${inbox} select id,booking_id,studio_id,event,due_at,created_at,read_at,project_title,inviter from inbox where ($2::boolean = false or read_at is null) order by created_at desc,id desc limit $3 offset $4`,
          [
            actor.id,
            query.unread === 'true',
            query.pageSize + 1,
            (query.page - 1) * query.pageSize,
          ],
        );
        return { items: rows.slice(0, query.pageSize), hasMore: rows.length > query.pageSize };
      }),
  });
  route(
    'PATCH',
    '/v1/me/notifications/read-all',
    empty,
    (c, tx) => tx.execute(readAll, [c.userId]),
    { status: 204 },
  );
  route('PATCH', '/v1/me/notifications/:id', empty, (c, tx) =>
    tx.one(readOne, [c.userId, c.params.id]),
  );
  route('GET', '/v1/me/message-activity', empty, (_c, tx) => conversations.messageActivity(tx));
  route('GET', '/v1/conversations', empty, (c, tx) =>
    conversations.listConversations(
      tx,
      c.query.scope === 'direct',
      c.query.studio ? schemas.idSchema.parse(c.query.studio) : null,
      c.query.id ? schemas.idSchema.parse(c.query.id) : null,
    ),
  );
  route(
    'GET',
    '/v1/team-conversations',
    empty,
    (c, tx) => conversations.listTeamConversations(tx, studioQuery.parse(c.query).studioId),
    { query: studioQuery },
  );
  route('POST', '/v1/studios/:id/team-conversation', empty, (c, tx) =>
    conversations.findStudioTeam(tx, c.params.id),
  );
  route('GET', '/v1/conversations/:id/quotes', empty, (c, tx) =>
    conversations.listQuotes(tx, c.params.id),
  );
  route('POST', '/v1/conversations/:id/quotes', schemas.quoteInputSchema, (c, tx, i) =>
    conversations.sendQuote(tx, c.params.id, c.userId, i),
  );
  route(
    'GET',
    '/v1/project-conversations',
    empty,
    (c, tx) => {
      const { studioId, project, room } = threadQuery.parse(c.query);
      return conversations.listProjectThreads(tx, {
        studioId,
        projectId: project ?? null,
        roomId: room ?? null,
      });
    },
    { query: threadQuery },
  );
  route('POST', '/v1/conversations', schemas.conversationInputSchema, (c, tx, i) =>
    conversations.contact(tx, {
      clientId: c.userId,
      photographerId: i.providerType === 'photographer' ? i.providerId : null,
      studioId: i.providerType === 'studio' ? i.providerId : null,
    }),
  );
  route('GET', '/v1/conversations/:id/messages', empty, (c, tx) =>
    conversations.listMessages(
      tx,
      c.params.id,
      c.query.before ? schemas.idSchema.parse(c.query.before) : null,
      c.query.scope === 'direct' ? 'direct' : 'all',
    ),
  );
  route(
    'POST',
    '/v1/conversations/:id/messages',
    schemas.conversationMessageInputSchema,
    async (c, tx, i) => {
      await conversations.readConversation(tx, c.params.id);
      if (i.storagePath)
        await media.verify('conversation-files', i.storagePath, `${c.userId}/${c.params.id}`);
      return conversations.persistMessage(tx, c.userId, c.params.id, null, i);
    },
  );
  route('GET', '/v1/conversation-messages/:id/file', empty, async (c, tx) => {
    const message = await tx.one<conversations.ConversationMessage>(
      'select * from room_messages where id=$1 and private.can_read_conversation_message(id)',
      [c.params.id],
    );
    requireCondition(message.storagePath, 404, 'file_not_found');
    return {
      bucket: message.roomId ? 'room-files' : 'conversation-files',
      storagePath: message.storagePath,
    };
  });
  route('GET', '/v1/bookings/:id', empty, (c, tx) => booking(tx, c.params.id));
  route('POST', '/v1/bookings/:id/issues', schemas.bookingReasonSchema, (c, tx, input) =>
    reportIssue(tx, c.params.id, c.userId, input.reason),
  );
  route('GET', '/v1/admin/booking-issues', empty, async (c, tx) => {
    await admin(tx);
    return listIssues(
      tx,
      z.coerce
        .number()
        .int()
        .min(1)
        .max(10000)
        .parse(c.query.page ?? 1),
    );
  });
  route(
    'PATCH',
    '/v1/admin/bookings/:id/issue',
    schemas.bookingReasonSchema.extend({
      issueId: schemas.idSchema,
      version: z.number().int().positive(),
      cancel: z.boolean(),
    }),
    async (c, tx, input) => {
      await admin(tx);
      return resolveIssue(tx, c.params.id, c.userId, input);
    },
  );
  route('GET', '/v1/admin/booking-completions', empty, async (c, tx) => {
    await requireAdminRead(tx);
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .parse(c.query.page ?? 1);
    return bookings.listCompletions(tx, page);
  });
  route(
    'PATCH',
    '/v1/admin/bookings/:id/completion-hold',
    schemas.completionHoldInputSchema,
    async (c, tx, i) => {
      await admin(tx);
      return bookings.setCompletionHold(tx, c.params.id, i);
    },
  );
  route(
    'POST',
    '/v1/bookings/:id/transitions',
    schemas.transitionInputSchema,
    (c, tx, i) => bookings.transition(tx, c.params.id, i),
    { status: 200 },
  );
  route('PATCH', '/v1/bookings/:id/schedule', schemas.scheduleInputSchema, (c, tx, i) =>
    bookings.reschedule(tx, c.params.id, i),
  );
  route('GET', '/v1/bookings/:id/grouping-status', empty, async (c, tx) => {
    await booking(tx, c.params.id);
    const job = await tx.optional<{ status: string }>(
      `select j.status from galleries g join private.gallery_group_jobs j
       on g.id=j.gallery_id and g.round=j.proof_round
       where g.booking_id=$1 and (g.status<>'draft' or private.provider_side($1))`,
      [c.params.id],
    );
    return { status: job?.status ?? null };
  });
  route(
    'GET',
    '/v1/bookings/:id/workspace',
    empty,
    async (c, tx) => {
      const { studioId, view } = workspaceQuery.parse(c.query);
      const result = await bookings.workspace(
        tx,
        c.params.id,
        c.userId,
        view === 'brief',
        studioId,
      );
      if (studioId) {
        requireCondition(
          result.booking.studioId === studioId && result.isProvider && !result.isClient,
          404,
          'not_found',
        );
      }
      const images = result.images as { storagePath: string }[];
      const urls = await media.galleryUrls(images.map((image) => image.storagePath));
      result.images = images.map((image) => ({ ...image, ...urls.get(image.storagePath) }));
      result.deliveries = await Promise.all(
        result.deliveries.map(async (i) => {
          const file = i as { storagePath: string; fileName: string; driveUrl?: string | null };
          return {
            ...(i as object),
            url: file.driveUrl ?? (await media.url('deliveries', file.storagePath, file.fileName)),
          };
        }),
      );
      return result;
    },
    { query: workspaceQuery },
  );
  route('POST', '/v1/bookings/:id/brief-versions', schemas.briefContentSchema, async (c, tx, i) => {
    const paths = i.requirements?.referencePaths ?? [];
    if (paths.length) await booking(tx, c.params.id);
    for (const path of paths) {
      const inherited = await tx.optional(
        "select id from brief_versions where booking_id=$1 and content->'requirements'->'referencePaths' ? $2 limit 1",
        [c.params.id, path],
      );
      if (!inherited) await media.verify('brief-references', path, c.userId);
    }
    return bookings.createBrief(tx, c.params.id, c.userId, i);
  });
  route('GET', '/v1/bookings/:id/brief-versions/:briefId/reference', empty, async (c, tx) => {
    await booking(tx, c.params.id);
    const index = z.coerce.number().int().min(0).max(11).parse(c.query.index);
    const reference = await tx.one<{ path: string | null }>(
      "select content->'requirements'->'referencePaths'->>$3::integer as path from brief_versions where id=$1 and booking_id=$2",
      [c.params.briefId, c.params.id, index],
    );
    requireCondition(reference.path, 404, 'file_not_found');
    return { url: await media.url('brief-references', reference.path) };
  });
  route(
    'POST',
    '/v1/bookings/:id/brief-versions/:briefId/revision',
    schemas.bookingReasonSchema,
    (c, tx, i) => bookings.closeBrief(tx, c.params.id, c.params.briefId, c.userId, i.reason),
  );
  route(
    'POST',
    '/v1/bookings/:id/brief-versions/:briefId/approve',
    empty,
    (c, tx) => bookings.approveBrief(tx, c.params.id, c.params.briefId, c.userId),
    { status: 200 },
  );
  route('GET', '/v1/shoot-rooms/:id/messages', empty, (c, tx) =>
    conversations.listMessages(
      tx,
      c.params.id,
      c.query.before ? schemas.idSchema.parse(c.query.before) : null,
      'room',
    ),
  );
  route('POST', '/v1/shoot-rooms/:id/messages', schemas.messageInputSchema, async (c, tx, i) => {
    await access(tx, 'room', c.params.id);
    if (i.storagePath) await media.verify('room-files', i.storagePath, c.params.id);
    return room.sendMessage(tx, c.userId, c.params.id, i, c.requestKey);
  });
  route('POST', '/v1/shoot-rooms/:id/milestones', schemas.milestoneInputSchema, (c, tx, i) =>
    room.milestone(tx, c.userId, c.params.id, i),
  );
  route(
    'PATCH',
    '/v1/shoot-rooms/:id/milestones/:milestoneId',
    z.object({ status: z.enum(['todo', 'done']) }),
    async (c, tx, i) => {
      const currentRoom = await room.openRoom(tx, c.params.id);
      await providerSide(tx, currentRoom.bookingId);
      return tx.one(
        'update room_milestones set status=$3,updated_by=$4,updated_at=now() where id=$1 and room_id=$2 returning *',
        [c.params.milestoneId, c.params.id, i.status, c.userId],
      );
    },
  );
  route('POST', '/v1/shoot-rooms/:id/decisions', schemas.decisionInputSchema, (c, tx, i) =>
    room.decision(tx, c.userId, c.params.id, i),
  );
  route(
    'PATCH',
    '/v1/shoot-rooms/:id/decisions/:decisionId',
    z.object({ status: z.enum(['agreed', 'rejected']) }),
    (c, tx, i) => room.updateDecision(tx, c.userId, c.params.id, c.params.decisionId, i.status),
  );
  async function editablePreviewGallery(tx: Transaction, id: string) {
    const b = await booking(tx, id, true);
    await providerSide(tx, id);
    requireCondition(b.status === 'in_progress' || b.status === 'proofing', 422, 'gallery_locked');
    room.requireSubmissionStart(b.scheduledStart);
    const gallery =
      b.status === 'in_progress'
        ? await tx.one<{ id: string; round: number }>(
            "select id,round from galleries where booking_id=$1 and status='draft' for update",
            [id],
          )
        : await tx.optional<{ id: string; round: number }>(
            "select id,round from galleries where booking_id=$1 and (status='draft' or ($2 and status='open_for_selection')) and round>1 for update",
            [id, !room.proofingTerms(b).mode],
          );
    requireCondition(gallery, 422, 'gallery_locked');
    return { ...gallery, retouch: room.isRetouch(b) && gallery.round > 1 };
  }

  route(
    'PATCH',
    '/v1/bookings/:id/gallery-drive',
    z.object({
      url: schemas.driveShareUrlSchema.nullable(),
      sourceId: schemas.idSchema.optional(),
      expectedUrl: schemas.galleryDriveUrlSchema.optional(),
      label: z.string().trim().max(120).optional(),
      add: z.boolean().optional(),
      round: z.number().int().positive().optional(),
    }),
    async (c, tx, input) => {
      const gallery = await editablePreviewGallery(tx, c.params.id);
      requireCondition(
        input.round === undefined || input.round === gallery.round,
        409,
        'stale_version',
      );
      const keys = [gallery.id, gallery.round];
      requireCondition(
        gallery.round > 1 ||
          !input.url ||
          schemas.galleryDriveUrlSchema.safeParse(input.url).success,
        422,
        'invalid_selection',
      );
      let sourceId = input.sourceId;
      if (!sourceId && !input.add) {
        const sources = await tx.rows<{ id: string }>(
          'select id from gallery_drive_sources where gallery_id=$1 and round=$2 limit 2',
          keys,
        );
        requireCondition(sources.length < 2, 409, 'stale_version');
        sourceId = sources[0]?.id;
      }
      if (sourceId) {
        if (input.url) {
          await tx.one(
            'update gallery_drive_sources set url=$4,label=coalesce($5,label) where gallery_id=$1 and round=$2 and id=$3 returning id',
            [...keys, sourceId, input.url, input.label ?? null],
          );
        } else {
          const removed = await tx.optional(
            'delete from gallery_drive_sources where gallery_id=$1 and round=$2 and id=$3 and ($4::text is null or url=$4) returning id',
            [...keys, sourceId, input.expectedUrl ?? null],
          );
          requireCondition(removed, 409, 'stale_version');
        }
      } else if (input.url) {
        await tx.execute(
          `insert into gallery_drive_sources(gallery_id,round,url,label) values($1,$2,$3,$4)
          on conflict do nothing`,
          [...keys, input.url, input.label ?? ''],
        );
      }
      return { url: input.url };
    },
  );

  route(
    'POST',
    '/v1/bookings/:id/gallery-images',
    schemas.galleryImageInputSchema,
    async (c, tx, i) => {
      const gallery = await editablePreviewGallery(tx, c.params.id);
      requireCondition(i.round === undefined || i.round === gallery.round, 409, 'stale_version');
      if (i.storagePath.includes('/round-'))
        requireCondition(
          i.storagePath.startsWith(`${c.params.id}/round-${gallery.round}/`),
          409,
          'stale_version',
        );
      if (gallery.retouch && !i.originalImageId) {
        // Drive selections have filenames, not gallery image IDs to replace.
        const selected = await tx.optional(
          'select image_id from gallery_selections where gallery_id=$1 and round=1 limit 1',
          [gallery.id],
        );
        requireCondition(!selected, 422, 'invalid_selection');
      } else {
        requireCondition(gallery.retouch === Boolean(i.originalImageId), 422, 'invalid_selection');
      }
      if (i.originalImageId) {
        requireCondition(
          i.round === gallery.round &&
            i.storagePath.startsWith(`${c.params.id}/round-${gallery.round}/`),
          409,
          'stale_version',
        );
        const original = await room.selectedOriginal(tx, c.params.id, i.originalImageId);
        const file = await media.verify('gallery-previews', i.storagePath, c.params.id);
        const replaced = await tx.optional(
          `insert into gallery_images(gallery_id,storage_path,width,height,caption,provenance,proof_round,original_image_id)
           values($1,$2,$3,$4,$5,$6,$7,$8)
           on conflict(original_image_id,proof_round) do update set
             storage_path=excluded.storage_path,width=excluded.width,height=excluded.height,
             provenance=excluded.provenance
           where gallery_images.gallery_id=excluded.gallery_id
             and not exists (select 1 from photo_feedback f where f.image_id=gallery_images.id)
           returning *`,
          [
            gallery.id,
            i.storagePath,
            file.width,
            file.height,
            original.caption,
            i.provenance,
            gallery.round,
            i.originalImageId,
          ],
        );
        requireCondition(replaced, 422, 'selection_locked');
        return replaced;
      }
      const file = await media.verify('gallery-previews', i.storagePath, c.params.id);
      const image = await tx.optional(
        `insert into gallery_images(gallery_id,storage_path,width,height,caption,provenance,proof_round)
         values($1,$2,$3,$4,$5,$6,$7) on conflict(storage_path) do nothing returning *`,
        [
          gallery.id,
          i.storagePath,
          file.width,
          file.height,
          i.caption,
          i.provenance,
          gallery.round,
        ],
      );
      return (
        image ??
        tx.one(
          'select * from gallery_images where gallery_id=$1 and storage_path=$2 and proof_round=$3',
          [gallery.id, i.storagePath, gallery.round],
        )
      );
    },
  );
  route('DELETE', '/v1/bookings/:id/gallery-images/:imageId', empty, async (c, tx) => {
    const b = await booking(tx, c.params.id, true);
    await providerSide(tx, b.id);
    requireCondition(['in_progress', 'proofing'].includes(b.status), 422, 'gallery_locked');
    await tx.one(
      `delete from gallery_images i using galleries g
         where i.id=$2 and i.gallery_id=g.id and g.booking_id=$1 and i.proof_round=g.round
           and (g.status='draft' or ($3 and g.round>1 and g.status='open_for_selection'))
           and not exists (select 1 from gallery_selections where image_id=i.id)
           and not exists (select 1 from photo_feedback where image_id=i.id)
           and not exists (select 1 from ai_artifacts where original_image_id=i.id)
         returning i.id`,
      [b.id, c.params.imageId, !room.proofingTerms(b).mode],
    );
    return { ok: true };
  });
  route(
    'PATCH',
    '/v1/bookings/:id/gallery-groups',
    z
      .object({
        round: z.number().int().positive(),
        action: z.enum(['group', 'separate', 'automatic']),
        images: z
          .array(z.object({ id: schemas.idSchema, key: z.string().max(100).nullable() }))
          .min(1)
          .max(500),
      })
      .refine(
        (input) =>
          new Set(input.images.map((image) => image.id)).size === input.images.length &&
          (input.action !== 'group' || input.images.length > 1),
      ),
    async (c, tx, input) => {
      const b = await booking(tx, c.params.id, true);
      await providerSide(tx, c.params.id);
      requireCondition(['in_progress', 'proofing'].includes(b.status), 422, 'gallery_locked');
      const gallery = await tx.one<{ id: string; round: number }>(
        'select id,round from galleries where booking_id=$1 for update',
        [b.id],
      );
      requireCondition(gallery.round === input.round, 409, 'stale_version');
      const job = await tx.optional<{ status: string }>(
        'select status from private.gallery_group_jobs where gallery_id=$1 and proof_round=$2 for update',
        [gallery.id, gallery.round],
      );
      requireCondition(!job || ['ready', 'failed'].includes(job.status), 409, 'stale_version');
      // Auto keys are UUIDs. A manual key stays reserved across subsequent worker runs.
      const key = input.action === 'group' ? 'manual:' + uuidv7() : null;
      const updated = await tx.rows<{ id: string; similarityGroupKey: string | null }>(
        `
      update gallery_images i
      set similarity_group_key=case when $4='separate' then 'manual:solo:'||i.id::text else $5::text end
      from jsonb_to_recordset($3::jsonb) as chosen(id uuid,key text)
      where i.gallery_id=$1 and i.proof_round=$2 and i.id=chosen.id
        and (case when i.similarity_group_key like 'manual:%' or $6::boolean then i.similarity_group_key end)
          is not distinct from chosen.key
      returning i.id,i.similarity_group_key`,
        [
          gallery.id,
          gallery.round,
          JSON.stringify(input.images),
          input.action,
          key,
          job?.status === 'ready',
        ],
      );
      // Throw inside the transaction so a stale selection cannot leave a partial edit.
      requireCondition(updated.length === input.images.length, 409, 'stale_version');
      if (input.action === 'automatic')
        await tx.execute('select private.enqueue_gallery_groups($1,$2)', [
          gallery.id,
          gallery.round,
        ]);
      return updated;
    },
  );
  route(
    'POST',
    '/v1/bookings/:id/gallery-groups/retry',
    empty,
    async (c, tx) => {
      await providerSide(tx, c.params.id);
      await tx.execute(
        `update private.gallery_group_jobs j
       set revision=j.revision+1,status='pending',attempts=0,run_after=now(),lease_until=null
       from galleries g where g.booking_id=$1 and j.gallery_id=g.id and j.proof_round=g.round
         and j.status='failed'`,
        [c.params.id],
      );
      return { ok: true };
    },
    { status: 200 },
  );
  route('POST', '/v1/bookings/:id/selections', schemas.selectionInputSchema, (c, tx, i) =>
    room.submitSelection(tx, c.userId, c.params.id, i),
  );
  route(
    'POST',
    '/v1/bookings/:id/gallery/publish',
    z.object({ round: z.number().int().min(2) }),
    (c, tx, i) => room.publishProof(tx, c.params.id, i.round),
  );
  route('POST', '/v1/bookings/:id/selections/approve', empty, (c, tx) =>
    room.approveProof(tx, c.params.id, c.userId),
  );
  route('POST', '/v1/bookings/:id/photo-feedback', schemas.photoFeedbackInputSchema, (c, tx, i) =>
    room.addPhotoFeedback(tx, c.params.id, c.userId, i),
  );
  route('POST', '/v1/bookings/:id/selections/revision-request', empty, (c, tx) =>
    room.requestSelectionRevision(tx, c.params.id, c.userId),
  );
  route(
    'POST',
    '/v1/bookings/:id/selections/reopen',
    empty,
    (c, tx) => room.reopenSelection(tx, c.params.id),
    { status: 200 },
  );
  async function deliveryTarget(
    tx: Transaction,
    id: string,
    input: z.infer<typeof schemas.photoTargetSchema>,
  ) {
    const b = await booking(tx, id, true);
    await providerSide(tx, id);
    requireCondition(b.status === 'proofing', 422, 'delivery_locked');
    room.requireSubmissionStart(b.scheduledStart);
    const round = await room.requireDeliveryRound(tx, b);
    requireCondition(input.round === undefined || input.round === round, 409, 'stale_version');
    if (input.originalImageId) {
      requireCondition(room.isRetouch(b), 422, 'invalid_selection');
      requireCondition(input.round === round, 409, 'stale_version');
      await room.selectedOriginal(tx, id, input.originalImageId);
    }
    return { b, round };
  }
  route(
    'PATCH',
    '/v1/bookings/:id/delivery-drive',
    schemas.deliveryDriveInputSchema,
    async (c, tx, input) => {
      const { b, round } = await deliveryTarget(tx, c.params.id, input);
      const key = [b.id, round, input.id];
      if (!input.url) {
        return tx.one(
          'delete from deliveries where booking_id=$1 and selection_round=$2 and id=$3 and drive_url is not null returning id',
          key,
        );
      }
      const name = input.label || 'Google Drive';
      if (input.id)
        return tx.one(
          'update deliveries set drive_url=$4,file_name=$5 where booking_id=$1 and selection_round=$2 and id=$3 and drive_url is not null returning *',
          [...key, input.url, name],
        );
      const existing = await tx.optional(
        'select id from deliveries where booking_id=$1 and selection_round=$2 and drive_url is not null limit 1',
        [b.id, round],
      );
      requireCondition(!existing, 409, 'stale_version');
      return tx.one(
        'insert into deliveries(booking_id,selection_round,drive_url,file_name) values($1,$2,$3,$4) returning *',
        [b.id, round, input.url, name],
      );
    },
  );
  const deliveryFileName = z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine(
      (name) =>
        !/[\\/]/.test(name) && Array.from(name).every((character) => character.charCodeAt(0) >= 32),
    );
  route(
    'POST',
    '/v1/bookings/:id/delivery-upload',
    schemas.photoTargetSchema.extend({
      fileName: deliveryFileName,
      size: z.number().int().positive(),
    }),
    async (c, tx, i) => {
      const { b } = await deliveryTarget(tx, c.params.id, i);
      return media.prepareDelivery(b.id, i.fileName, i.size);
    },
  );
  route(
    'POST',
    '/v1/bookings/:id/deliveries',
    schemas.photoTargetSchema.extend({
      storagePath: z.string().max(500),
      fileName: deliveryFileName,
      size: z.number().int().positive().optional(),
    }),
    async (c, tx, i) => {
      const { b, round } = await deliveryTarget(tx, c.params.id, i);
      requireCondition(!i.originalImageId || i.size !== undefined, 422, 'invalid_selection');
      if (i.size !== undefined) {
        const existing = await tx.optional<{ originalImageId?: string | null }>(
          'select * from deliveries where booking_id=$1 and storage_path=$2 and selection_round=$3',
          [b.id, i.storagePath, round],
        );
        if (existing) {
          requireCondition(
            (existing.originalImageId ?? undefined) === i.originalImageId,
            422,
            'invalid_selection',
          );
          return existing;
        }
        const original = await media.verifyOriginalDelivery(
          i.storagePath,
          b.id,
          i.fileName,
          i.size,
        );
        if (i.originalImageId)
          return tx.one(
            `insert into deliveries(booking_id,storage_path,file_name,mime_type,selection_round,size_bytes,original_image_id)
             values($1,$2,$3,$4,$5,$6,$7)
             on conflict(original_image_id,selection_round) do update set storage_path=excluded.storage_path,
               file_name=excluded.file_name,mime_type=excluded.mime_type,size_bytes=excluded.size_bytes
             where deliveries.booking_id=excluded.booking_id returning *`,
            [
              b.id,
              i.storagePath,
              i.fileName,
              original.contentType,
              round,
              i.size,
              i.originalImageId,
            ],
          );
        return tx.one(
          'insert into deliveries(booking_id,storage_path,file_name,mime_type,selection_round,size_bytes) values($1,$2,$3,$4,$5,$6) returning *',
          [b.id, i.storagePath, i.fileName, original.contentType, round, i.size],
        );
      }
      const file = await media.verify('deliveries', i.storagePath, c.params.id, false);
      return tx.one(
        'insert into deliveries(booking_id,storage_path,file_name,mime_type,selection_round) values($1,$2,$3,$4,$5) returning *',
        [
          c.params.id,
          i.storagePath,
          file.mimeType === 'image/webp' ? webpFileName(i.fileName) : i.fileName,
          file.mimeType,
          round,
        ],
      );
    },
  );
  route('DELETE', '/v1/bookings/:id/deliveries/:deliveryId', empty, async (c, tx) => {
    const { b, round } = await deliveryTarget(tx, c.params.id, {});
    const removed = await tx.optional(
      'delete from deliveries where booking_id=$1 and selection_round=$2 and id=$3 and drive_url is null returning id',
      [b.id, round, c.params.deliveryId],
    );
    requireCondition(removed, 404, 'not_found');
    return removed;
  });
  route('GET', '/v1/me/portfolios/:id/approved-photos', empty, (c, tx) =>
    portfolioSampleSources(tx, c.userId, c.params.id),
  );
  const verifySample = createPortfolioUploadVerifier(env);
  route('POST', '/v1/bookings/:id/deliveries/:deliveryId/portfolio', sampleAction, (c, tx, input) =>
    changeSample(tx, c.params.id, c.params.deliveryId, c.userId, input, {
      media,
      verify: verifySample,
      stage: (path) =>
        db.run(c.userId, (t) =>
          t.execute('insert into private.pending_portfolio_uploads(storage_path) values ($1)', [
            path,
          ]),
        ),
    }),
  );
  route('POST', '/v1/bookings/:id/reviews', schemas.reviewInputSchema, (c, tx, i) =>
    room.review(tx, c.userId, c.params.id, i),
  );
  route('PATCH', '/v1/bookings/:id/review', schemas.reviewInputSchema, (c, tx, i) =>
    moderation.resubmitReview(tx, c.params.id, c.userId, i),
  );
  route('GET', '/v1/me/timeline', empty, async (c, tx) => {
    const [from, to] = scheduleRange(c.query);
    return tx.rows(
      'select * from bookings where private.can_read_booking(id) and scheduled_start>=$1 and scheduled_start<$2 order by scheduled_start',
      [from, to],
    );
  });
  route('GET', '/v1/me/schedule', empty, (_c, tx) =>
    tx.rows(
      'select e.*,lower(during) as starts_at,upper(during) as ends_at from schedule_entries e where private.owns_provider(e.photographer_id,null) or exists(select 1 from studio_resources r where r.id=e.resource_id and private.is_manager(r.studio_id)) order by lower(during) desc limit 200',
    ),
  );
  route('POST', '/v1/me/schedule/blocks', schemas.blockInputSchema, async (c, tx, i) => {
    let pid: string | null = null;
    if (i.resourceId) {
      const r = await tx.one<{ studioId: string }>(
        'select studio_id from studio_resources where id=$1 and is_active and deleted_at is null',
        [i.resourceId],
      );
      await manager(tx, r.studioId);
    } else
      pid = (
        await tx.one<{ id: string }>('select id from photographers where user_id=$1', [c.userId])
      ).id;
    return tx.one(
      "insert into schedule_entries(photographer_id,resource_id,during,label) values($1,$2,tstzrange($3,$4,'[)'),$5) returning *",
      [pid, i.resourceId ?? null, i.startsAt, i.endsAt, i.label],
    );
  });
  route(
    'DELETE',
    '/v1/me/schedule/blocks/:id',
    empty,
    async (c, tx) => {
      const e = await tx.one<{
        photographerId: string | null;
        resourceId: string | null;
        bookingId: string | null;
      }>('select * from schedule_entries where id=$1 for update', [c.params.id]);
      requireCondition(!e.bookingId, 422, 'booking_reservation');
      if (e.photographerId)
        await assertProviderOwnership(tx, c.userId, {
          photographerId: e.photographerId,
          studioId: null,
        });
      else {
        const r = await tx.one<{ studioId: string }>(
          'select studio_id from studio_resources where id=$1',
          [e.resourceId],
        );
        await manager(tx, r.studioId);
      }
      await tx.execute('delete from schedule_entries where id=$1', [c.params.id]);
    },
    { status: 204 },
  );
  route('POST', '/v1/reports', schemas.reportInputSchema, (c, tx, i) =>
    moderation.reportContent(tx, c.userId, i),
  );
  route('GET', '/v1/admin/accounts', empty, (_c, tx) => listAdminAccounts(tx));
  route(
    'POST',
    '/v1/admin/account-candidates',
    z.object({ term: z.string().trim().min(2).max(schemas.maxEmailLength) }),
    (_c, tx, input) => findAdminCandidates(tx, input.term),
    { status: 200 },
  );
  route('PATCH', '/v1/admin/accounts/:id', schemas.adminRoleChangeSchema, (c, tx, input) =>
    changeAdminRole(tx, c.userId, c.params.id, input),
  );
  route('GET', '/v1/admin/reports', empty, async (_c, tx) => {
    await requireAdminRead(tx);
    return tx.rows(`select id, target_type, target_id, reason, status, outcome, created_at,
      status='open' and exists (
        select 1 from private.moderation_events e where e.report_id=r.id and e.action='deferred'
      ) as awaiting_verification
      from content_reports r order by created_at desc,id desc limit 100`);
  });
  route('GET', '/v1/admin/reports/:id', empty, (c, tx) =>
    moderation.getReport(tx, c.params.id, (path) => media.url('portfolio-images', path)),
  );
  route('POST', '/v1/admin/reports/:id/decisions', schemas.reportDecisionSchema, (c, tx, i) =>
    moderation.decideReport(tx, c.params.id, c.userId, i),
  );
  route('GET', '/v1/admin/review-reassessments', empty, async (_c, tx) => {
    await requireAdminRead(tx);
    return tx.rows(`select r.id, r.rating, r.comment, r.moderation_reason, r.reassessment_requested_at,
      coalesce(history.events, '[]'::jsonb) as history from reviews r
      left join lateral (
        select jsonb_agg(jsonb_build_object('id',e.id,'action',e.action,'reason',e.reason,
          'created_at',e.created_at,'previous_review',case when e.previous_review is not null then
            jsonb_build_object('comment',e.previous_review->'comment','rating',e.previous_review->'rating')
          end) order by e.created_at,e.id) as events
        from private.moderation_events e where e.target_type='review' and e.target_id=r.id
      ) history on true
      where r.reassessment_requested_at is not null and r.is_hidden and r.deleted_at is null
      order by r.reassessment_requested_at,r.id limit 100`);
  });
  route(
    'POST',
    '/v1/admin/review-reassessments/:id/decisions',
    schemas.reassessmentDecisionSchema,
    (c, tx, i) => moderation.decideReassessment(tx, c.params.id, c.userId, i.approve, i.reason),
  );
  route(
    'PATCH',
    '/v1/admin/reports/:id',
    z.object({ status: z.enum(['open', 'resolved']) }),
    async (c, tx, i) => {
      await admin(tx);
      return tx.one('update content_reports set status=$2 where id=$1 returning *', [
        c.params.id,
        i.status,
      ]);
    },
  );
  route(
    'POST',
    '/v1/admin/moderation',
    schemas.reportInputSchema
      .pick({ targetType: true, targetId: true })
      .extend({ isHidden: z.boolean() }),
    async (_c, tx, i) => {
      await admin(tx);
      const table = {
        portfolio: 'portfolios',
        portfolio_image: 'portfolio_images',
        photographer: 'photographers',
        studio: 'studios',
        review: 'reviews',
        message: 'room_messages',
      }[i.targetType];
      if (i.targetType === 'portfolio')
        return tx.one(`update portfolios set status=$2 where id=$1 returning *`, [
          i.targetId,
          i.isHidden ? 'hidden' : 'draft',
        ]);
      return tx.one(`update ${table} set is_hidden=$2 where id=$1 returning id`, [
        i.targetId,
        i.isHidden,
      ]);
    },
  );

  // AI network calls are outside DB transactions; persisted reservations serialize spend.
  app.post('/v1/creative-projects/:id/assistant', async (request) => {
    const actor = await authenticateVerified(authenticate, request.headers.authorization);
    const id = schemas.idSchema.parse((request.params as { id: string }).id);
    const input = schemas.assistantInputSchema.parse(request.body);
    const language = schemas.requestLanguage(request.headers['accept-language']);
    if (input.mode === 'brief') return { data: await ai.plan(actor.id, id, input.text, language) };
    if (input.mode === 'action')
      return { data: await ai.proposeAction(actor.id, id, input.text, language) };
    throw new ApiError(400, 'VALIDATION_ERROR', 'use_streaming_chat');
  });
  app.post('/v1/creative-projects/:id/chat', async (request, reply) => {
    const actor = await authenticateVerified(authenticate, request.headers.authorization);
    const id = schemas.idSchema.parse((request.params as { id: string }).id);
    const body = z
      .object({
        messages: z
          .array(
            z.object({
              role: z.string(),
              parts: z.array(z.object({ type: z.string(), text: z.string().optional() })),
            }),
          )
          .max(100),
      })
      .parse(request.body);
    const last = body.messages.at(-1);
    requireCondition(last?.role === 'user', 400, 'user_message_required');
    const text = z
      .string()
      .trim()
      .min(1)
      .max(4000)
      .parse(
        last.parts
          .filter((p) => p.type === 'text')
          .map((p) => p.text ?? '')
          .join('\n'),
      );
    const language = schemas.requestLanguage(request.headers['accept-language']);
    const stream = await ai.chat(actor.id, id, text, language);
    return reply.send(
      createUIMessageStreamResponse({
        stream: toUIMessageStream({
          stream: stream.stream,
          sendReasoning: false,
          onError: () => aiStreamError(language),
        }),
      }),
    );
  });
}
