import { z } from 'zod';
import { genreSchema, lookupEmailSchema } from '@frameroom/shared';

import { createPortfolioUploadVerifier } from '../lib/portfolio-upload.js';
import { availability, availabilitySetting } from '../services/availability.js';
import { defineRoute, validateResponse, type ApiModule } from '../plugins/route.js';
import {
  exploreProviderSchema,
  directoryProviderSchema,
  exploreQuerySchema,
  idSchema,
  idParamsSchema,
  myInvitationSchema,
  myStudioSchema,
  ownedPortfolioSchema,
  ownedServiceSchema,
  photographerDisplayNameQuerySchema,
  photographerLookupParamsSchema,
  portfolioDetailSchema,
  portfolioImageInputSchema,
  portfolioImageSchema,
  portfolioImageTagsInputSchema,
  portfolioImageEditSchema,
  portfolioInputSchema,
  portfolioListQuerySchema,
  photoListQuerySchema,
  providerDetailSchema,
  providerListQuerySchema,
  publicPortfolioSchema,
  discoveryPhotoSchema,
  respondInvitationInputSchema,
  serviceAddOnInputSchema,
  serviceAddOnSchema,
  serviceDetailSchema,
  serviceInputSchema,
  studioInputSchema,
  studioInvitationInputSchema,
  studioInvitationSchema,
  studioMemberParamsSchema,
  studioMemberRoleSchema,
  studioResourceInputSchema,
  studioResourceSchema,
  studioSchema,
  studioTeamMemberSchema,
  tagSchema,
  updateStudioMemberRoleInputSchema,
  type ProviderLookup,
} from '../schemas/catalog.js';
import * as catalog from '../services/catalog.js';
import { createCloudCatalog } from '../services/cloud-catalog.js';
import { createPhotoSearch } from '../services/photo-search.js';
import {
  MediaService,
  portfolioDisplayImage,
  thumbnailCache,
  requireStoragePath,
  thumbnailPath,
} from '../services/media.js';
import { ApiError, requireCondition } from '../lib/errors.js';

/** 102: Provider discovery and catalog routes (/v1/*). */
export const catalogModule: ApiModule = {
  name: 'catalog',
  register(app, deps) {
    const cloud = deps.db.isConfigured ? null : createCloudCatalog(deps.env);
    const preparePhotoSearch = createPhotoSearch(deps.env.PHOTO_ENCODER_URL);
    const { API_PUBLIC_ORIGIN, SUPABASE_URL } = deps.env;
    const media = new MediaService(deps.env);
    const cachedThumbnail = thumbnailCache();
    const providerDetail = (type: 'photographer' | 'studio', lookup: ProviderLookup) =>
      cloud
        ? cloud.detail(type, lookup)
        : deps.db.run(null, (tx) =>
            catalog.getProviderDetail(tx, type, lookup, SUPABASE_URL, API_PUBLIC_ORIGIN),
          );
    app.get('/v1/portfolio-media', async (request, reply) => {
      const { path, size } = z
        .object({ path: z.string().max(500), size: z.enum(['thumb', 'preview']).optional() })
        .parse(request.query);
      let objectPath = path;
      if (/^https?:\/\//i.test(path)) {
        const prefix = `${SUPABASE_URL?.replace(/\/+$/, '')}/storage/v1/object/public/portfolio-images/`;
        requireCondition(SUPABASE_URL && path.startsWith(prefix), 404, 'file_not_found');
        try {
          objectPath = decodeURIComponent(path.slice(prefix.length));
        } catch {
          throw new ApiError(400, 'VALIDATION_ERROR', 'invalid_storage_path');
        }
      }
      requireStoragePath(objectPath);
      const visible = cloud
        ? await cloud.publicImageOwner(path)
        : await deps.db.run(null, (tx) =>
            tx.optional<{ owner: string }>(
              `select coalesce('@'||uploader.user_name, '@'||pr.user_name, st.name, ph.display_name, 'FrameRoom') as owner from portfolio_images i join portfolios p on p.id=i.portfolio_id
               left join photographers ph on ph.id=p.photographer_id left join profiles pr on pr.id=ph.user_id
               left join studios st on st.id=p.studio_id
               left join profiles uploader on uploader.id::text=split_part(i.storage_path,'/',1) and split_part(i.storage_path,'/',2)=p.id::text
           where i.storage_path=$1 and not i.is_hidden and p.status='published'
             and p.deleted_at is null and private.provider_visible(p.photographer_id,p.studio_id)
           limit 1`,
              [path],
            ),
          );
      requireCondition(visible, 404, 'file_not_found');
      const preview =
        size === 'thumb' && objectPath.endsWith('.webp') ? thumbnailPath(objectPath) : objectPath;
      const owner = typeof visible === 'string' ? visible : visible.owner;
      const render = async () =>
        portfolioDisplayImage(
          await media.download(
            'portfolio-images',
            preview,
            preview !== objectPath ? objectPath : undefined,
          ),
          owner,
          size,
        );
      const display = size
        ? await cachedThumbnail(JSON.stringify([objectPath, owner, size]), render)
        : await render();
      return reply
        .header('Cache-Control', 'private, max-age=60, must-revalidate')
        .header('X-Content-Type-Options', 'nosniff')
        .header('Content-Disposition', 'inline; filename="frameroom-photo.webp"')
        .type('image/webp')
        .send(display);
    });
    const verifyPortfolioUpload = createPortfolioUploadVerifier(deps.env);
    // ---------- 102a: Public discovery ----------
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/explore',
      summary: 'Public provider discovery with genre, location, price and pagination filters.',
      access: 'public',
      query: exploreQuerySchema,
      response: z.array(exploreProviderSchema),
      handler: ({ query, transaction }) =>
        cloud
          ? cloud.list(query)
          : transaction((tx) =>
              catalog.exploreProviders(tx, query, SUPABASE_URL, API_PUBLIC_ORIGIN),
            ),
    });

    for (const [plural, type] of [
      ['photographers', 'photographer'],
      ['studios', 'studio'],
    ] as const) {
      const setting = z.object({ availabilityPublic: z.boolean() });
      defineRoute(app, deps, {
        method: 'GET',
        url: `/v1/${plural}/:id/availability`,
        summary: 'Show the public booking slots of a provider.',
        access: 'public',
        params: idParamsSchema,
        query: z.object({ genre: genreSchema.optional() }),
        response: setting.extend({
          slots: z.array(
            z.object({
              start: z.string(),
              end: z.string(),
              available: z.boolean(),
              availablePhotographers: z.number().int().nonnegative(),
            }),
          ),
        }),
        handler: ({ params, query, transaction }) =>
          transaction((tx) => availability(tx, type, params.id, query.genre)),
      });
      defineRoute(app, deps, {
        method: 'GET',
        url: `/v1/${plural}/:id/availability-setting`,
        summary: 'Read the provider calendar visibility setting.',
        access: 'verified',
        params: idParamsSchema,
        response: setting,
        handler: ({ params, transaction }) =>
          transaction((tx) => availabilitySetting(tx, type, params.id)),
      });
      defineRoute(app, deps, {
        method: 'PATCH',
        url: `/v1/${plural}/:id/availability-setting`,
        summary: 'Change the provider calendar visibility setting.',
        access: 'verified',
        params: idParamsSchema,
        body: setting,
        response: setting,
        handler: ({ params, body, transaction }) =>
          transaction((tx) => availabilitySetting(tx, type, params.id, body.availabilityPublic)),
      });
      defineRoute(app, deps, {
        method: 'GET',
        url: `/v1/${plural}`,
        summary: `List visible public ${plural} with pagination and filters.`,
        access: 'public',
        query: providerListQuerySchema,
        response: z.array(directoryProviderSchema),
        handler: ({ query, transaction }) =>
          cloud
            ? cloud.list(query, type)
            : transaction((tx) => catalog.listProviders(tx, type, query)),
      });

      defineRoute(app, deps, {
        method: 'GET',
        url: `/v1/${plural}/:id`,
        summary:
          type === 'photographer'
            ? 'Public photographer detail by exact display name or UUID.'
            : 'Public studio detail by UUID.',
        access: 'public',
        params: type === 'photographer' ? photographerLookupParamsSchema : idParamsSchema,
        response: providerDetailSchema,
        errors: type === 'photographer' ? [404, 409] : [404],
        handler: ({ params }) =>
          providerDetail(
            type,
            type === 'photographer' && !idSchema.safeParse(params.id).success
              ? { displayName: params.id }
              : { id: params.id },
          ),
      });
      defineRoute(app, deps, {
        method: 'GET',
        url: `/v1/${plural}/by-username`,
        summary: `Public ${type} detail by unique username.`,
        access: 'public',
        query: z.object({ userName: studioInputSchema.shape.userName.unwrap() }),
        response: providerDetailSchema,
        errors: [404],
        handler: ({ query }) => providerDetail(type, { userName: query.userName }),
      });
    }

    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/photographers/by-name',
      summary:
        'Public photographer detail using an exact display name, including reserved path names.',
      access: 'public',
      query: photographerDisplayNameQuerySchema,
      response: providerDetailSchema,
      errors: [404, 409],
      handler: ({ query }) => providerDetail('photographer', { displayName: query.displayName }),
    });

    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/tags',
      summary: 'List all taxonomy tags ordered by kind and name.',
      access: 'public',
      response: z.array(tagSchema),
      handler: ({ transaction }) =>
        cloud ? cloud.tags() : transaction((tx) => catalog.getAllTags(tx)),
    });

    // ---------- 102b: Studios & Team ----------
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/me/studios',
      summary: 'List studios where the caller is a member.',
      access: 'verified',
      response: z.array(myStudioSchema),
      handler: ({ actor, transaction }) => transaction((tx) => catalog.listMyStudios(tx, actor.id)),
    });

    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/studios',
      summary: 'Create a studio and add the caller as its initial manager.',
      access: 'verified',
      body: studioInputSchema.extend({
        city: z.string().trim().min(1).max(100),
        address: z.string().trim().min(1).max(200),
      }),
      response: studioSchema,
      errors: [403, 409],
      handler: ({ actor, body, transaction }) =>
        transaction(async (tx) =>
          validateResponse(studioSchema, await catalog.createStudio(tx, actor.id, body)),
        ),
    });

    defineRoute(app, deps, {
      method: 'PATCH',
      url: '/v1/studios/:id',
      summary: 'Update studio details (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      body: studioInputSchema.or(
        z.object({ userName: studioInputSchema.shape.userName.unwrap() }).strict(),
      ),
      response: studioSchema,
      errors: [403, 409],
      handler: ({ actor, params, body, transaction }) =>
        transaction(async (tx) =>
          validateResponse(studioSchema, await catalog.updateStudio(tx, actor.id, params.id, body)),
        ),
    });

    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/studios/:id/username-availability',
      summary:
        'Check the studio username namespace without reserving a handle (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      query: z.object({ userName: studioInputSchema.shape.userName.unwrap() }),
      response: z.object({ available: z.boolean() }),
      handler: ({ actor, params, query, transaction }) =>
        transaction((tx) =>
          catalog.studioHandleAvailability(tx, actor.id, params.id, query.userName),
        ),
    });

    const studioImage = z.object({
      kind: z.enum(['avatar', 'cover']),
      storagePath: z.string().max(500),
    });
    defineRoute(app, deps, {
      method: 'PATCH',
      url: '/v1/studios/:id/profile-images',
      summary: 'Replace a studio avatar or cover (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      body: studioImage,
      response: studioImage,
      errors: [403, 404],
      handler: ({ actor, params, body, transaction }) =>
        transaction(async (tx) => {
          await catalog.requireStudioManager(tx, params.id, actor.id);
          const bucket = body.kind === 'avatar' ? 'avatars' : 'profile-covers';
          const column = body.kind === 'avatar' ? 'avatar_path' : 'cover_path';
          await media.verify(bucket, body.storagePath, `studios/${params.id}`);
          await tx.one(
            `update studios set ${column}=$2, updated_at=now()
             where id=$1 and private.is_manager(id) returning id`,
            [params.id, body.storagePath],
          );
          return body;
        }),
    });

    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/studios/:id/team',
      summary: 'List members of a studio (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      response: z.array(studioTeamMemberSchema),
      errors: [403],
      handler: ({ actor, params, transaction }) =>
        transaction((tx) => catalog.getStudioTeam(tx, actor.id, params.id)),
    });
    const invitationCandidates = z.array(
      z.object({
        id: idSchema,
        displayName: z.string(),
        userName: z.string(),
        avatarPath: z.string().nullish(),
      }),
    );
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/studios/:id/invitable-photographers',
      summary: 'Search active photographers eligible for a studio invitation by name or username.',
      access: 'verified',
      params: idParamsSchema,
      query: z.object({ term: z.string().trim().min(2).max(100) }),
      response: invitationCandidates,
      handler: ({ actor, params, query, transaction }) =>
        transaction((tx) => catalog.searchInvitablePhotographers(tx, actor.id, params.id, query)),
    });
    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/studios/:id/invitable-photographers',
      summary: 'Look up an eligible photographer by exact verified email (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      body: z.object({ email: lookupEmailSchema }),
      status: 200,
      response: invitationCandidates,
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => catalog.searchInvitablePhotographers(tx, actor.id, params.id, body)),
    });
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/studios/:id/invitable-members',
      summary: 'Search accounts eligible for the requested studio role (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      query: z.object({ term: z.string().trim().min(2).max(100), role: studioMemberRoleSchema }),
      response: invitationCandidates,
      handler: ({ actor, params, query, transaction }) =>
        transaction((tx) =>
          catalog.searchInvitableAccounts(tx, actor.id, params.id, query.role, {
            term: query.term,
          }),
        ),
    });
    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/studios/:id/invitable-members',
      summary: 'Look up an eligible account by exact verified email (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      body: z.object({ email: lookupEmailSchema, role: studioMemberRoleSchema }),
      status: 200,
      response: invitationCandidates,
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) =>
          catalog.searchInvitableAccounts(tx, actor.id, params.id, body.role, {
            email: body.email,
          }),
        ),
    });
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/studios/:id/members/:userId/active-bookings',
      summary: 'List bookings currently assigned to this studio member.',
      access: 'verified',
      params: studioMemberParamsSchema,
      response: z.array(
        z.object({ id: z.string().uuid(), serviceName: z.string(), scheduledStart: z.string() }),
      ),
      handler: ({ actor, params, transaction }) =>
        transaction(async (tx) => {
          await catalog.requireStudioManager(tx, params.id, actor.id);
          return tx.rows(
            `select b.id,b.service_name,b.scheduled_start from bookings b
           join photographers p on p.user_id=$2
           where b.studio_id=$1 and b.status not in ('rejected','cancelled','completed')
             and (p.id=b.assigned_photographer_id or exists (
               select 1 from booking_team t where t.booking_id=b.id and t.photographer_id=p.id))
           order by b.scheduled_start,b.id`,
            [params.id, params.userId],
          );
        }),
    });

    // ---------- 102c: Services ----------
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/services/:id',
      summary: 'Get an active service with its provider, example portfolios and active add-ons.',
      access: 'public',
      params: idParamsSchema,
      response: serviceDetailSchema,
      errors: [404],
      handler: ({ params, transaction }) =>
        cloud
          ? cloud.service(params.id)
          : transaction((tx) =>
              catalog.getServiceDetail(tx, params.id, SUPABASE_URL, API_PUBLIC_ORIGIN),
            ),
    });

    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/me/services',
      summary: 'List non-deleted services owned by the caller or their managed studios.',
      access: 'verified',
      response: z.array(ownedServiceSchema),
      handler: ({ actor, transaction }) =>
        transaction((tx) => catalog.listMyServices(tx, actor.id)),
    });

    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/services',
      summary: 'Create a personal photographer service.',
      access: 'verified',
      body: serviceInputSchema,
      response: ownedServiceSchema,
      errors: [403, 404],
      handler: ({ actor, body, transaction }) =>
        transaction((tx) => catalog.createPersonalService(tx, actor.id, body)),
    });

    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/studios/:id/services',
      summary: 'Create a service owned by a studio (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      body: serviceInputSchema,
      response: ownedServiceSchema,
      errors: [403],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => catalog.createStudioService(tx, actor.id, params.id, body)),
    });

    defineRoute(app, deps, {
      method: 'PATCH',
      url: '/v1/services/:id',
      summary: 'Update an owned photographer or studio service.',
      access: 'verified',
      params: idParamsSchema,
      body: serviceInputSchema,
      response: ownedServiceSchema,
      errors: [403],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => catalog.updateService(tx, actor.id, params.id, body)),
    });

    defineRoute(app, deps, {
      method: 'DELETE',
      url: '/v1/services/:id',
      summary: 'Soft-delete an owned service and mark it inactive.',
      access: 'verified',
      params: idParamsSchema,
      status: 204,
      envelope: false,
      response: z.undefined(),
      errors: [403],
      handler: async ({ actor, params, transaction }) => {
        await transaction((tx) => catalog.deleteService(tx, actor.id, params.id));
        return undefined;
      },
    });

    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/photos',
      summary: 'Browse and search public photographs with caption, tag and visual relevance.',
      access: 'public',
      query: photoListQuerySchema,
      response: z.union([
        z.array(discoveryPhotoSchema),
        z.object({ items: z.array(discoveryPhotoSchema), hasMore: z.boolean() }),
      ]),
      handler: async ({ query, transaction }) => {
        let photos;
        if (query.q || (query.tags?.length ?? 0) + Number(Boolean(query.tag)) > 1) {
          const args = await preparePhotoSearch(query);
          photos = cloud
            ? await cloud.searchPhotos(args)
            : await transaction((tx) =>
                catalog.searchDiscoveryPhotos(tx, args, SUPABASE_URL, API_PUBLIC_ORIGIN),
              );
        } else {
          photos = cloud
            ? await cloud.photos(query)
            : await transaction((tx) =>
                catalog.listDiscoveryPhotos(tx, query, SUPABASE_URL, API_PUBLIC_ORIGIN),
              );
        }
        return query.pagination === 'explicit'
          ? { items: photos.slice(0, query.pageSize), hasMore: photos.length > query.pageSize }
          : photos;
      },
    });

    // ---------- 102d: Portfolios & Images ----------
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/me/portfolios',
      summary: 'List non-deleted portfolios owned by the caller or their managed studios.',
      access: 'verified',
      response: z.array(ownedPortfolioSchema),
      handler: ({ actor, transaction }) =>
        transaction((tx) =>
          catalog.listMyPortfolios(tx, actor.id, (path) => media.url('portfolio-images', path)),
        ),
    });

    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/portfolios',
      summary: 'Browse published portfolios with genre, tag, keyword and sort filters.',
      access: 'public',
      query: portfolioListQuerySchema,
      response: z.array(publicPortfolioSchema),
      handler: ({ query, transaction }) =>
        cloud
          ? cloud.portfolios(query)
          : transaction((tx) =>
              catalog.listPublicPortfolios(tx, query, SUPABASE_URL, API_PUBLIC_ORIGIN),
            ),
    });

    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/portfolios/:id',
      summary: 'Get an album or one photograph with up to six other images in that album.',
      query: z.object({ photoId: idSchema.optional() }),
      access: 'public',
      params: idParamsSchema,
      response: portfolioDetailSchema,
      errors: [404],
      handler: ({ params, query, transaction }) =>
        cloud
          ? cloud.portfolio(params.id, query.photoId)
          : transaction((tx) =>
              catalog.getPortfolioDetail(tx, params.id, SUPABASE_URL, {
                photoId: query.photoId,
                apiOrigin: API_PUBLIC_ORIGIN,
              }),
            ),
    });

    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/me/portfolios/:id',
      summary: 'Read a portfolio in the owner editor, including unpublished drafts.',
      access: 'verified',
      params: idParamsSchema,
      response: portfolioDetailSchema,
      errors: [403, 404],
      handler: ({ actor, params, transaction }) =>
        transaction((tx) =>
          catalog.getPortfolioDetail(tx, params.id, SUPABASE_URL, {
            ownerId: actor.id,
            ownerUrls: (paths) => media.portfolioUrls(paths),
          }),
        ),
    });

    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/portfolios',
      summary: 'Create a personal photographer portfolio.',
      access: 'verified',
      body: portfolioInputSchema,
      response: ownedPortfolioSchema,
      errors: [403],
      handler: ({ actor, body, transaction }) =>
        transaction((tx) => catalog.createPersonalPortfolio(tx, actor.id, body)),
    });

    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/studios/:id/portfolios',
      summary: 'Create a portfolio owned by a studio (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      body: portfolioInputSchema,
      response: ownedPortfolioSchema,
      errors: [403],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => catalog.createStudioPortfolio(tx, actor.id, params.id, body)),
    });

    defineRoute(app, deps, {
      method: 'PATCH',
      url: '/v1/portfolios/:id',
      summary: 'Update an owned photographer or studio portfolio.',
      access: 'verified',
      params: idParamsSchema,
      body: portfolioInputSchema,
      response: ownedPortfolioSchema,
      errors: [403],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => catalog.updatePortfolio(tx, actor.id, params.id, body)),
    });

    defineRoute(app, deps, {
      method: 'DELETE',
      url: '/v1/portfolios/:id',
      summary: 'Soft-delete an owned portfolio.',
      access: 'verified',
      params: idParamsSchema,
      status: 204,
      envelope: false,
      response: z.undefined(),
      errors: [403],
      handler: async ({ actor, params, transaction }) => {
        await transaction((tx) => catalog.deletePortfolio(tx, actor.id, params.id));
        return undefined;
      },
    });

    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/portfolios/:id/images',
      summary: 'Attach an uploaded image to an owned portfolio with provenance and optional tags.',
      access: 'verified',
      params: idParamsSchema,
      body: portfolioImageInputSchema,
      response: portfolioImageSchema,
      errors: [403, 409],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) =>
          catalog.addPortfolioImage(
            tx,
            actor.id,
            params.id,
            body,
            verifyPortfolioUpload,
            deps.env.SUPABASE_URL,
            API_PUBLIC_ORIGIN,
          ),
        ),
    });

    defineRoute(app, deps, {
      method: 'DELETE',
      url: '/v1/portfolio-images/:id',
      summary: 'Remove an image from an owned portfolio.',
      access: 'verified',
      params: idParamsSchema,
      status: 204,
      envelope: false,
      response: z.undefined(),
      errors: [403, 404],
      handler: async ({ actor, params, transaction }) => {
        await transaction((tx) => catalog.removePortfolioImage(tx, actor.id, params.id));
        return undefined;
      },
    });

    defineRoute(app, deps, {
      method: 'PATCH',
      url: '/v1/portfolio-images/:id',
      summary: 'Edit a photo caption, provenance or manual tags and return its current tags.',
      access: 'verified',
      params: idParamsSchema,
      body: portfolioImageEditSchema,
      response: z.array(tagSchema),
      errors: [403, 404, 409],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => catalog.editPortfolioImage(tx, actor.id, params.id, body)),
    });

    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/portfolio-images/:id/cover',
      summary: 'Choose a visible photo as the cover of its owned portfolio.',
      access: 'verified',
      params: idParamsSchema,
      body: z.object({}),
      status: 204,
      envelope: false,
      response: z.undefined(),
      errors: [403, 404, 409],
      handler: async ({ actor, params, transaction }) => {
        await transaction((tx) => catalog.setPortfolioCover(tx, actor.id, params.id));
        return undefined;
      },
    });

    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/portfolio-images/:id/move',
      summary: 'Move an owned portfolio photo earlier or later.',
      access: 'verified',
      params: idParamsSchema,
      body: z.object({ direction: z.enum(['earlier', 'later']) }),
      status: 204,
      envelope: false,
      response: z.undefined(),
      errors: [403, 404, 409],
      handler: async ({ actor, params, body, transaction }) => {
        await transaction((tx) =>
          catalog.movePortfolioImage(tx, actor.id, params.id, body.direction),
        );
        return undefined;
      },
    });

    defineRoute(app, deps, {
      method: 'PATCH',
      url: '/v1/portfolio-images/:id/tags',
      summary: 'Replace tag assignments on a portfolio image.',
      access: 'verified',
      params: idParamsSchema,
      body: portfolioImageTagsInputSchema,
      response: z.array(tagSchema),
      errors: [403],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => catalog.editPortfolioImage(tx, actor.id, params.id, body)),
    });

    // ---------- 102e: Invitations, Members, Resources & Add-ons ----------
    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/me/invitations',
      summary: 'List pending studio invitations for the caller.',
      access: 'verified',
      response: z.array(myInvitationSchema),
      handler: ({ actor, transaction }) =>
        transaction((tx) => catalog.listMyInvitations(tx, actor.id)),
    });

    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/studios/:id/invitations',
      summary: 'List invitations sent by this studio (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      response: z.array(
        studioInvitationSchema
          .pick({ id: true, role: true, status: true, createdAt: true })
          .extend({
            displayName: z.string(),
            userName: z.string(),
            avatarPath: z.string().nullable(),
          }),
      ),
      handler: ({ actor, params, transaction }) =>
        transaction((tx) => catalog.getStudioInvitations(tx, actor.id, params.id)),
    });

    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/studios/:id/invitations',
      summary: 'Invite an account to join a studio with the requested role (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      body: studioInvitationInputSchema,
      response: studioInvitationSchema,
      errors: [403, 404, 409, 422],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => catalog.createStudioInvitation(tx, actor.id, params.id, body)),
    });

    defineRoute(app, deps, {
      method: 'PATCH',
      url: '/v1/invitations/:id',
      summary: 'Accept, decline, or revoke a pending studio invitation.',
      access: 'verified',
      params: idParamsSchema,
      body: respondInvitationInputSchema,
      response: studioInvitationSchema,
      errors: [403, 409],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => catalog.respondToInvitation(tx, actor.id, params.id, body.status)),
    });

    defineRoute(app, deps, {
      method: 'PATCH',
      url: '/v1/studios/:id/members/:userId',
      summary: 'Update a studio member role while protecting the last manager.',
      access: 'verified',
      params: studioMemberParamsSchema,
      body: updateStudioMemberRoleInputSchema,
      response: studioTeamMemberSchema,
      errors: [403, 409],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) =>
          catalog
            .updateStudioMemberRole(tx, actor.id, params.id, params.userId, body.role)
            .then((member) => validateResponse(studioTeamMemberSchema, member)),
        ),
    });

    defineRoute(app, deps, {
      method: 'DELETE',
      url: '/v1/studios/:id/members/:userId',
      summary:
        'Remove a studio member while protecting the last manager and active booking assignments.',
      access: 'verified',
      params: studioMemberParamsSchema,
      status: 204,
      envelope: false,
      response: z.undefined(),
      errors: [403, 409],
      handler: async ({ actor, params, transaction }) => {
        await transaction((tx) =>
          catalog.removeStudioMember(tx, actor.id, params.id, params.userId),
        );
        return undefined;
      },
    });

    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/studios/:id/resources',
      summary: 'List non-deleted resources of a studio (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      response: z.array(studioResourceSchema),
      errors: [403],
      handler: ({ actor, params, transaction }) =>
        transaction((tx) => catalog.listStudioResources(tx, actor.id, params.id)),
    });

    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/studios/:id/resources',
      summary: 'Create a studio resource (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      body: studioResourceInputSchema,
      response: studioResourceSchema,
      errors: [403],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => catalog.createStudioResource(tx, actor.id, params.id, body)),
    });

    defineRoute(app, deps, {
      method: 'PATCH',
      url: '/v1/resources/:id',
      summary: 'Update a studio resource (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      body: studioResourceInputSchema,
      response: studioResourceSchema,
      errors: [403],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => catalog.updateStudioResource(tx, actor.id, params.id, body)),
    });

    defineRoute(app, deps, {
      method: 'DELETE',
      url: '/v1/resources/:id',
      summary: 'Soft-delete a studio resource (current manager only).',
      access: 'verified',
      params: idParamsSchema,
      status: 204,
      envelope: false,
      response: z.undefined(),
      errors: [403],
      handler: async ({ actor, params, transaction }) => {
        await transaction((tx) => catalog.deleteStudioResource(tx, actor.id, params.id));
        return undefined;
      },
    });

    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/services/:id/add-ons',
      summary: 'List active add-ons for an active service of a visible provider.',
      access: 'public',
      params: idParamsSchema,
      response: z.array(serviceAddOnSchema),
      errors: [404],
      handler: ({ params, transaction }) =>
        cloud
          ? cloud.serviceAddOns(params.id)
          : transaction((tx) => catalog.listServiceAddOns(tx, params.id)),
    });

    defineRoute(app, deps, {
      method: 'GET',
      url: '/v1/me/services/:id/add-ons',
      summary: 'List active and inactive add-ons for an owned service.',
      access: 'verified',
      params: idParamsSchema,
      response: z.array(serviceAddOnSchema),
      errors: [403, 404],
      handler: ({ actor, params, transaction }) =>
        transaction((tx) => catalog.listOwnedAddOns(tx, actor.id, params.id)),
    });

    defineRoute(app, deps, {
      method: 'PATCH',
      url: '/v1/services/:id/add-ons/:addOnId',
      summary: 'Update an add-on for an owned service.',
      access: 'verified',
      params: z.object({ id: idSchema, addOnId: idSchema }),
      body: serviceAddOnInputSchema,
      response: serviceAddOnSchema,
      errors: [403, 404],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) =>
          catalog.updateServiceAddOn(tx, actor.id, params.id, params.addOnId, body),
        ),
    });

    defineRoute(app, deps, {
      method: 'POST',
      url: '/v1/services/:id/add-ons',
      summary: 'Create an add-on for an owned service.',
      access: 'verified',
      params: idParamsSchema,
      body: serviceAddOnInputSchema,
      response: serviceAddOnSchema,
      errors: [403],
      handler: ({ actor, params, body, transaction }) =>
        transaction((tx) => catalog.createServiceAddOn(tx, actor.id, params.id, body)),
    });
  },
};
