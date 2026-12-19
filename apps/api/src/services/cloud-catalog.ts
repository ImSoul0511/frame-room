import { createClient, type PostgrestError } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  lookupEmailSchema,
  profileSchema,
  ownPhotographerSchema,
  type OnboardingInput,
  type Profile,
} from '@frameroom/shared';

import type { ApiEnv } from '../config/env.js';
import { ApiError, requireCondition } from '../lib/errors.js';
import { provinceNames } from '../lib/provinces.js';
import type { PhotoSearchArgs } from './photo-search.js';
import { normalizeRow } from '../repositories/database.js';
import type {
  ExploreQuery,
  Provider,
  ProviderListQuery,
  ProviderLookup,
  PortfolioListQuery,
  PhotoListQuery,
} from '../schemas/catalog.js';
import {
  photoPageWindow,
  packageFilters,
  providerDetailSchema,
  portfolioDetailSchema,
  publicPortfolioSchema,
  serviceAddOnSchema,
  serviceDetailSchema,
  tagSchema,
} from '../schemas/catalog.js';
import {
  buildPublicPortfolioImageUrl,
  buildPublicPortfolioThumbnailUrl,
  discoveryPreview,
  mapRankedPhoto,
  singleDisplayNameMatch,
} from './catalog.js';

const portfolioPreviewSchema = publicPortfolioSchema.extend({
  photographers: z.object({ displayName: z.string() }).nullish(),
  studios: z.object({ name: z.string() }).nullish(),
  portfolioImages: z
    .array(
      z.object({
        storagePath: z.string(),
        sortOrder: z.number(),
        isHidden: z.boolean(),
        imageTags: z
          .array(
            z.object({
              tags: tagSchema.extend({ isActive: z.boolean().optional() }).nullable(),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
});

function check(error: PostgrestError | null, conflictReason = 'already_exists') {
  if (!error) return;
  if (error.code === '23505') throw new ApiError(409, 'CONFLICT', conflictReason);
  throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'database_unavailable');
}

/** The Cloud account preview has no PostgreSQL transaction adapter. */
export async function requireCloudBusinessAccount(env: ApiEnv, userId: string) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)
    throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'database_not_configured');
  const client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .limit(1);
  check(error);
  requireCondition(data?.length === 0);
}

/** Public reads retain the anonymous client's RLS; account writes are scoped by verified routes. */
export function createCloudCatalog(env: ApiEnv) {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return null;
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const publicClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, options);
  const accountClient = () => {
    if (!env.SUPABASE_SERVICE_ROLE_KEY)
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'database_not_configured');
    return createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY, options);
  };

  async function publicService(id: string) {
    const { data, error } = await publicClient
      .from('services')
      .select('*')
      .eq('id', id)
      .eq('is_active', true)
      .is('deleted_at', null)
      .maybeSingle();
    check(error);
    if (!data) throw new ApiError(404, 'NOT_FOUND', 'service_not_found');
    return data;
  }

  async function publicServiceAddOns(id: string) {
    const { data, error } = await publicClient
      .from('service_add_ons')
      .select('*')
      .eq('service_id', id)
      .eq('is_active', true)
      .is('deleted_at', null)
      .order('name')
      .order('id');
    check(error);
    return z.array(serviceAddOnSchema).parse(normalizeRow(data ?? []));
  }

  function presentPortfolio(row: unknown, ownerName?: string) {
    const { portfolioImages, photographers, studios, ...portfolio } = portfolioPreviewSchema.parse(
      normalizeRow(row),
    );
    const images = portfolioImages
      .filter((image) => !image.isHidden)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const tags = images.flatMap((image) =>
      image.imageTags.flatMap(({ tags }) => (tags && tags.isActive !== false ? [tags] : [])),
    );
    return {
      ...portfolio,
      ownerName: ownerName ?? photographers?.displayName ?? studios?.name ?? null,
      coverUrl: buildPublicPortfolioImageUrl(
        env.SUPABASE_URL,
        images[0]?.storagePath,
        env.API_PUBLIC_ORIGIN,
        'preview',
      ),
      tags: [...new Map(tags.map((tag) => [tag.id, tag])).values()],
    };
  }

  const list = async (query: ExploreQuery | ProviderListQuery, type?: Provider['type']) => {
    const email = lookupEmailSchema.safeParse(query.q);
    const filters = packageFilters(query);
    let request = filters
      ? publicClient
          .rpc('match_provider_packages', {
            ...filters,
            keyword: email.success ? null : (query.q ?? null),
          })
          .select('*')
      : query.q && !email.success
        ? publicClient.rpc('search_provider_names', { keyword: query.q }).select('*')
        : publicClient.from('providers').select('*');
    if (type) request = request.eq('type', type);

    if (query.city) {
      const names = provinceNames(query.city);
      request =
        names.length === 1
          ? request.ilike('city', names[0])
          : request.or(names.map((name) => `city.ilike.${name}`).join(','));
    }
    if (query.district) request = request.ilike('district', query.district);
    if (email.success) {
      const pattern = email.data.replace(/_/g, '\\_');
      const types = type ? [type] : (['photographer', 'studio'] as const);
      const matches = await Promise.all(
        types.map((kind) => {
          const contact = publicClient
            .from(kind === 'photographer' ? 'photographers' : 'studios')
            .select('id')
            .eq('is_hidden', false)
            .ilike('contact_email', pattern);
          return kind === 'studio' ? contact.is('deleted_at', null) : contact;
        }),
      );
      for (const result of matches) check(result.error);
      const ids = matches.flatMap(({ data }) => (data ?? []).map(({ id }) => id));
      if (!ids.length) return [];
      request = request.in('id', ids);
    }

    if ('ratingMin' in query && query.ratingMin !== undefined)
      request = request.gte('rating_avg', query.ratingMin);
    if ('sort' in query && query.sort === 'price')
      request = request.order('price_from', { ascending: true, nullsFirst: false });
    const start = (query.page - 1) * query.pageSize;
    const { data, error } = await request
      .order('rating_avg', { ascending: false, nullsFirst: false })
      .order('display_name')
      .order('id')
      .range(start, start + query.pageSize - 1);
    check(error);
    const providers = normalizeRow(data ?? []) as Provider[];
    const photographerIds = providers
      .filter((item) => item.type === 'photographer')
      .map((item) => item.id);
    const studioIds = providers
      .filter((provider) => provider.type === 'studio')
      .map(({ id }) => id);
    const ownerFilters = [
      photographerIds.length ? `photographer_id.in.(${photographerIds.join(',')})` : '',
      studioIds.length ? `studio_id.in.(${studioIds.join(',')})` : '',
    ].filter(Boolean);
    const identities = new Map<
      string,
      { userName?: string | null; avatarPath: string | null; coverPath: string | null }
    >();
    const [works, photographers, studios] = await Promise.all([
      !type && providers.length
        ? publicClient
            .from('portfolios')
            .select('photographer_id,studio_id,portfolio_images(storage_path)')
            .eq('status', 'published')
            .is('deleted_at', null)
            .or(ownerFilters.join(','))
            .order('published_at', { ascending: false })
            .order('id')
            .eq('portfolio_images.is_hidden', false)
            .order('sort_order', { referencedTable: 'portfolio_images' })
            .order('created_at', { referencedTable: 'portfolio_images' })
            .order('id', { referencedTable: 'portfolio_images' })
            .limit(1, { referencedTable: 'portfolio_images' })
        : null,
      photographerIds.length
        ? publicClient
            .from('photographers')
            .select('id,cover_path,profiles(user_name,avatar_path)')
            .in('id', photographerIds)
        : null,
      studioIds.length
        ? publicClient
            .from('studios')
            .select('id,user_name,avatar_path,cover_path')
            .in('id', studioIds)
        : null,
    ]);
    if (photographers) {
      check(photographers.error);
      for (const row of photographers.data ?? []) {
        const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
        identities.set(row.id, {
          userName: profile?.user_name ?? null,
          avatarPath: profile?.avatar_path ?? null,
          coverPath: row.cover_path ?? null,
        });
      }
    }
    if (studios) {
      check(studios.error);
      for (const row of studios.data ?? []) {
        identities.set(row.id, {
          userName: row.user_name,
          avatarPath: row.avatar_path ?? null,
          coverPath: row.cover_path ?? null,
        });
      }
    }
    if (!works)
      return providers.map((provider) => ({ ...provider, ...identities.get(provider.id) }));
    const { data: portfolios, error: portfolioError } = works;
    check(portfolioError);
    return providers.map((provider) => {
      const portfolio = portfolios?.find(
        (p) =>
          p.portfolio_images.length > 0 &&
          (provider.type === 'photographer'
            ? p.photographer_id === provider.id
            : p.studio_id === provider.id),
      );
      const path = portfolio?.portfolio_images[0]?.storage_path;
      return {
        ...provider,
        ...identities.get(provider.id),
        coverUrl: buildPublicPortfolioImageUrl(
          env.SUPABASE_URL,
          path,
          env.API_PUBLIC_ORIGIN,
          'preview',
        ),
      };
    });
  };

  const profile = async (userId: string): Promise<Profile> => {
    const client = accountClient();
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    check(error);
    if (!data) throw new ApiError(404, 'NOT_FOUND', 'profile_required');
    const [photographer, membership, admin] = await Promise.all([
      client.from('photographers').select('id').eq('user_id', userId).maybeSingle(),
      client
        .from('studio_members')
        .select('studio_id,studios!inner(id)')
        .eq('user_id', userId)
        .eq('role', 'manager')
        .is('studios.deleted_at', null)
        .limit(1),
      client.from('user_roles').select('role').eq('user_id', userId).limit(1),
    ]);
    for (const result of [photographer, membership, admin]) check(result.error);
    return profileSchema.parse({
      ...(normalizeRow(data) as object),
      roles: admin.data?.length
        ? admin.data.map(({ role }) => role)
        : [
            'client',
            ...(photographer.data ? ['photographer'] : []),
            ...(membership.data?.length ? ['studio_manager'] : []),
          ],
    });
  };

  return {
    list,
    profile,
    async searchPhotos(args: PhotoSearchArgs) {
      const { data, error } = await publicClient.rpc('search_portfolio_photos', args);
      check(error);
      return (data ?? []).map((row: unknown) =>
        mapRankedPhoto(normalizeRow(row), env.SUPABASE_URL, env.API_PUBLIC_ORIGIN),
      );
    },
    async photos(query: PhotoListQuery) {
      const tags = [...(query.tags ?? []), ...(query.tag ? [query.tag] : [])];
      const matching = tags.length ? ',matches:image_tags!inner(tags!inner(slug,is_active))' : '';
      let request = publicClient
        .from('portfolio_images')
        .select(
          `id,portfolio_id,width,height,caption,storage_path,portfolios!inner(photographers(display_name),studios(name)),image_tags(tags(*))${matching}`,
        )
        .eq('is_hidden', false)
        .eq('portfolios.status', 'published')
        .is('portfolios.deleted_at', null);
      if (query.photographerId)
        request = request.eq('portfolios.photographer_id', query.photographerId);
      if (query.studioId) request = request.eq('portfolios.studio_id', query.studioId);
      if (query.genre) request = request.eq('portfolios.genre', query.genre);
      if (tags.length)
        request = request.in('matches.tags.slug', tags).eq('matches.tags.is_active', true);
      if (query.q) request = request.ilike('caption', `%${query.q.replace(/[\\%_]/g, '\\$&')}%`);
      if (query.city) {
        // Filter the related provider before pagination, preserving a photo-sized page.
        const names = provinceNames(query.city);
        const { data, error } = await publicClient
          .from('providers')
          .select('id,type')
          .or(names.map((name) => `city.ilike.${name}`).join(','));
        check(error);
        const clauses = (data ?? []).map(
          (provider) =>
            `${provider.type === 'studio' ? 'studio_id' : 'photographer_id'}.eq.${provider.id}`,
        );
        if (!clauses.length) return [];
        request = request.or(clauses.join(','), { referencedTable: 'portfolios' });
      }
      request = request
        .order(query.sort === 'name' ? 'caption' : 'created_at', {
          ascending: query.sort === 'oldest' || query.sort === 'name',
        })
        .order('id');
      const { offset, limit } = photoPageWindow(query);
      const { data, error } = await request.range(offset, offset + limit - 1).returns<unknown[]>();
      check(error);
      return (data ?? []).map((input) => {
        const row = z
          .object({
            id: z.string(),
            portfolioId: z.string(),
            width: z.number().nullish(),
            height: z.number().nullish(),
            caption: z.string().nullish(),
            storagePath: z.string(),
            portfolios: z.object({
              photographers: z.object({ displayName: z.string() }).nullish(),
              studios: z.object({ name: z.string() }).nullish(),
            }),
            imageTags: z.array(
              z.object({ tags: tagSchema.extend({ isActive: z.boolean().optional() }).nullable() }),
            ),
          })
          .parse(normalizeRow(input));
        return {
          id: row.id,
          portfolioId: row.portfolioId,
          width: row.width,
          height: row.height,
          caption: row.caption ?? '',
          url: buildPublicPortfolioImageUrl(
            env.SUPABASE_URL,
            row.storagePath,
            env.API_PUBLIC_ORIGIN,
          )!,
          thumbnailUrl: buildPublicPortfolioThumbnailUrl(env.API_PUBLIC_ORIGIN, row.storagePath),
          preview: discoveryPreview(env.API_PUBLIC_ORIGIN, row.storagePath, row),
          ownerName: row.portfolios.photographers?.displayName ?? row.portfolios.studios?.name,
          tags: row.imageTags.flatMap((item) =>
            item.tags && item.tags.isActive !== false ? [item.tags] : [],
          ),
        };
      });
    },
    async portfolios(query: PortfolioListQuery) {
      let cityProviderFilter: string | undefined;
      if (query.city) {
        const names = provinceNames(query.city);
        let providers = publicClient.from('providers').select('id,type');
        providers =
          names.length === 1
            ? providers.ilike('city', names[0])
            : providers.or(names.map((name) => `city.ilike.${name}`).join(','));
        const { data, error } = await providers.limit(10000);
        check(error);
        const photographers = (data ?? [])
          .filter((item) => item.type === 'photographer')
          .map((item) => item.id);
        const studios = (data ?? [])
          .filter((item) => item.type === 'studio')
          .map((item) => item.id);
        if (!photographers.length && !studios.length) return [];
        cityProviderFilter = [
          photographers.length ? `photographer_id.in.(${photographers.join(',')})` : '',
          studios.length ? `studio_id.in.(${studios.join(',')})` : '',
        ]
          .filter(Boolean)
          .join(',');
      }
      const tags = [...(query.tags ?? []), ...(query.tag ? [query.tag] : [])];
      const matching = tags.length
        ? ',matches:portfolio_images!inner(is_hidden,image_tags!inner(tags!inner(slug)))'
        : '';
      let request = publicClient
        .from('portfolios')
        .select(
          `*,photographers(display_name),studios(name),portfolio_images(storage_path,sort_order,is_hidden,image_tags(tags(*)))${matching}`,
        )
        .eq('status', 'published')
        .is('deleted_at', null);
      if (query.genre) request = request.eq('genre', query.genre);
      if (cityProviderFilter) request = request.or(cityProviderFilter);
      if (tags.length) {
        request = request
          .eq('matches.is_hidden', false)
          .eq('matches.image_tags.tags.is_active', true);
        request =
          tags.length === 1
            ? request.eq('matches.image_tags.tags.slug', tags[0])
            : request.in('matches.image_tags.tags.slug', tags);
      }
      if (query.q) {
        const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`
          .replace(/\\/g, '\\\\')
          .replace(/"/g, '\\"');
        request = request.or(`title.ilike."${pattern}",description.ilike."${pattern}"`);
      }
      if (query.sort === 'name') request = request.order('title');
      else
        request = request
          .order('published_at', { ascending: query.sort === 'oldest', nullsFirst: false })
          .order('created_at', { ascending: query.sort === 'oldest' });
      const start = (query.page - 1) * query.pageSize;
      const { data, error } = await request.order('id').range(start, start + query.pageSize - 1);
      check(error);
      return (data ?? []).map((row) => presentPortfolio(row));
    },
    async tags() {
      const { data, error } = await publicClient.from('tags').select('*').order('name');
      check(error);
      return (data ?? [])
        .filter((tag) => tag.is_active !== false)
        .map((tag) => tagSchema.parse(normalizeRow(tag)));
    },
    async usernameAvailability(userId: string, userName: string) {
      const { data, error } = await accountClient()
        .from('profiles')
        .select('id')
        .eq('user_name', userName)
        .neq('id', userId)
        .limit(1);
      check(error);
      return { available: data?.length === 0 };
    },
    async createProfile(userId: string, input: { userName: string; displayName: string }) {
      const client = accountClient();
      const existing = await client.from('profiles').select('id').eq('id', userId).maybeSingle();
      check(existing.error);
      if (existing.data) return { profile: await profile(userId), created: false };
      const { error } = await client.from('profiles').insert({
        id: userId,
        user_name: input.userName,
        display_name: input.displayName,
      });
      if (error?.code === '23505') {
        const retry = await client.from('profiles').select('id').eq('id', userId).maybeSingle();
        check(retry.error);
        if (retry.data) return { profile: await profile(userId), created: false };
      }
      check(error, 'user_name_taken');
      return { profile: await profile(userId), created: true };
    },
    async completeOnboarding(userId: string, input: OnboardingInput) {
      const client = accountClient();
      const existing = await client.from('profiles').select('id').eq('id', userId).maybeSingle();
      check(existing.error);
      if (existing.data) return { profile: await profile(userId), created: false };
      const { error } = await client.from('profiles').insert({
        id: userId,
        user_name: input.userName,
        display_name: input.displayName,
      });
      if (error?.code === '23505') {
        const retry = await client.from('profiles').select('id').eq('id', userId).maybeSingle();
        check(retry.error);
        if (retry.data) return { profile: await profile(userId), created: false };
      }
      check(error, 'user_name_taken');
      if (input.accountType === 'photographer') {
        const { error: photoError } = await client.from('photographers').insert({
          user_id: userId,
          display_name: input.displayName,
          bio: input.bio,
          city: input.city,
          district: input.district,
          genres: input.genres,
          styles: input.styles,
          professional_roles: input.professionalRoles,
        });
        if (photoError) {
          await client.from('profiles').delete().eq('id', userId);
          check(photoError);
        }
      }
      return { profile: await profile(userId), created: true };
    },
    async updateProfile(userId: string, input: { userName: string; displayName: string }) {
      await profile(userId);
      const { error } = await accountClient()
        .from('profiles')
        .update({
          user_name: input.userName,
          display_name: input.displayName,
        })
        .eq('id', userId);
      check(error, 'user_name_taken');
      return profile(userId);
    },
    async updateAvatar(userId: string, avatarPath: string | null) {
      await profile(userId);
      const { error } = await accountClient()
        .from('profiles')
        .update({ avatar_path: avatarPath })
        .eq('id', userId);
      check(error);
      return profile(userId);
    },
    async photographer(userId: string) {
      const { data, error } = await accountClient()
        .from('photographers')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      check(error);
      return data ? ownPhotographerSchema.parse(normalizeRow(data)) : null;
    },
    async updatePhotographerCover(userId: string, path: string) {
      const { data, error } = await accountClient()
        .from('photographers')
        .update({ cover_path: path })
        .eq('user_id', userId)
        .select()
        .maybeSingle();
      check(error);
      if (!data) throw new ApiError(404, 'NOT_FOUND', 'not_found');
      return ownPhotographerSchema.parse(normalizeRow(data));
    },
    async savePhotographer(
      userId: string,
      input: {
        displayName: string;
        bio: string;
        city: string;
        district: string;
        genres: string[];
        styles: string[];
        contactEmail?: string | null;
        professionalRoles?: string[];
      },
      update = false,
    ) {
      const account = await profile(userId);
      if (!update) requireCondition(account.roles.includes('studio_manager'));
      const client = accountClient();
      const values = {
        display_name: input.displayName,
        bio: input.bio,
        city: input.city,
        district: input.district,
        genres: input.genres,
        styles: input.styles,
        ...(input.contactEmail === undefined ? {} : { contact_email: input.contactEmail }),
        ...(input.professionalRoles === undefined
          ? {}
          : { professional_roles: input.professionalRoles }),
      };
      const result = update
        ? await client.from('photographers').update(values).eq('user_id', userId).select().single()
        : await client
            .from('photographers')
            .insert({ ...values, user_id: userId })
            .select()
            .single();
      check(result.error);
      return ownPhotographerSchema.parse(normalizeRow(result.data));
    },
    async detail(type: 'photographer' | 'studio', lookup: ProviderLookup) {
      if ('userName' in lookup) {
        const identity =
          type === 'studio'
            ? await publicClient
                .from('studios')
                .select('id')
                .eq('user_name', lookup.userName)
                .eq('is_hidden', false)
                .is('deleted_at', null)
                .maybeSingle()
            : await publicClient
                .from('photographers')
                .select('id,profiles!inner(user_name)')
                .eq('profiles.user_name', lookup.userName)
                .maybeSingle();
        check(identity.error);
        if (!identity.data) throw new ApiError(404, 'NOT_FOUND', `${type}_not_found`);
        lookup = { id: identity.data.id };
      }
      const query = publicClient.from('providers').select('*').eq('type', type);
      const { data: matches, error } = await ('id' in lookup
        ? query.eq('id', lookup.id).limit(1)
        : query.eq('display_name', lookup.displayName).limit(2));
      check(error);
      const data = singleDisplayNameMatch(matches ?? []);
      if (!data) throw new ApiError(404, 'NOT_FOUND', `${type}_not_found`);
      const { id } = data;
      const owner = type === 'photographer' ? 'photographer_id' : 'studio_id';
      const [services, portfolios, reviews, cover] = await Promise.all([
        publicClient
          .from('services')
          .select('*')
          .eq(owner, id)
          .eq('is_active', true)
          .is('deleted_at', null),
        publicClient
          .from('portfolios')
          .select('*,portfolio_images(storage_path,sort_order,is_hidden,image_tags(tags(*)))')
          .eq(owner, id)
          .eq('status', 'published')
          .is('deleted_at', null),
        publicClient
          .from('reviews')
          .select('*')
          .eq(owner, id)
          .eq('is_hidden', false)
          .is('deleted_at', null),
        type === 'photographer'
          ? publicClient
              .from('photographers')
              .select('*,profiles(avatar_path,user_name)')
              .eq('id', id)
              .maybeSingle()
          : publicClient.from('studios').select('*').eq('id', id).maybeSingle(),
      ]);
      for (const result of [services, portfolios, reviews, cover]) check(result.error);
      return providerDetailSchema.parse({
        provider: normalizeRow(data),
        userName:
          type === 'studio'
            ? (z.object({ user_name: z.string().nullish() }).nullable().parse(cover.data)
                ?.user_name ?? null)
            : (z
                .object({ profiles: z.object({ user_name: z.string().nullish() }).nullish() })
                .nullable()
                .parse(cover.data)?.profiles?.user_name ?? null),
        coverPath:
          z.object({ cover_path: z.string().nullable().optional() }).nullable().parse(cover.data)
            ?.cover_path ?? null,
        avatarPath: z
          .object({
            avatar_path: z.string().nullish(),
            profiles: z.object({ avatar_path: z.string().nullable() }).nullable().optional(),
          })
          .nullable()
          .transform((row) => row?.avatar_path ?? row?.profiles?.avatar_path ?? null)
          .parse(cover.data),
        services: normalizeRow(services.data ?? []),
        portfolios: (portfolios.data ?? []).map((row) => presentPortfolio(row, data.display_name)),
        reviews: (reviews.data ?? []).map((review) => ({
          ...(normalizeRow(review) as object),
          authorName: '',
        })),
      });
    },
    async service(id: string) {
      const service = await publicService(id);
      const ownerId = service.photographer_id ?? service.studio_id;
      const owner = service.photographer_id ? 'photographer_id' : 'studio_id';
      const [provider, albums, addOns] = await Promise.all([
        service.photographer_id
          ? publicClient
              .from('photographers')
              .select('id,display_name,profiles(user_name)')
              .eq('id', ownerId)
              .maybeSingle()
          : publicClient
              .from('studios')
              .select('id,display_name:name,user_name')
              .eq('id', ownerId)
              .maybeSingle(),
        publicClient
          .from('portfolios')
          .select(
            'id,title,description,service_portfolios!inner(service_id),portfolio_images(id,caption,storage_path,width,height)',
          )
          .eq('service_portfolios.service_id', id)
          .eq(owner, ownerId)
          .eq('status', 'published')
          .is('deleted_at', null)
          .eq('portfolio_images.is_hidden', false)
          .order('published_at', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false })
          .order('id')
          .order('sort_order', { referencedTable: 'portfolio_images' })
          .order('created_at', { referencedTable: 'portfolio_images' })
          .order('id', { referencedTable: 'portfolio_images' })
          .limit(4, { referencedTable: 'portfolio_images' }),
        publicServiceAddOns(id),
      ]);
      check(provider.error);
      check(albums.error);
      if (!provider.data) throw new ApiError(404, 'NOT_FOUND', 'service_not_found');
      const identity = z
        .object({
          id: z.string(),
          display_name: z.string(),
          user_name: z.string().nullish(),
          profiles: z.object({ user_name: z.string().nullish() }).nullish(),
        })
        .parse(provider.data);
      return serviceDetailSchema.parse({
        service: normalizeRow(service),
        provider: {
          id: identity.id,
          type: service.owner_type,
          displayName: identity.display_name,
          userName: identity.profiles?.user_name ?? identity.user_name ?? null,
        },
        portfolios: (albums.data ?? []).map((album) => ({
          id: album.id,
          title: album.title,
          description: album.description,
          previews: album.portfolio_images.map((photo) => ({
            id: photo.id,
            caption: photo.caption,
            width: photo.width,
            height: photo.height,
            url: buildPublicPortfolioImageUrl(
              env.SUPABASE_URL,
              photo.storage_path,
              env.API_PUBLIC_ORIGIN,
              'preview',
            ),
          })),
        })),
        addOns,
      });
    },
    async serviceAddOns(id: string) {
      await publicService(id);
      return publicServiceAddOns(id);
    },
    async publicImageOwner(path: string) {
      const { data, error } = await publicClient
        .from('portfolio_images')
        .select(
          'id,portfolios!inner(photographers(display_name,profiles(user_name)),studios(name))',
        )
        .eq('storage_path', path)
        .eq('is_hidden', false)
        .eq('portfolios.status', 'published')
        .is('portfolios.deleted_at', null)
        .limit(1)
        .overrideTypes<
          {
            portfolios: {
              photographers: {
                display_name: string;
                profiles: { user_name: string } | null;
              } | null;
              studios: { name: string } | null;
            };
          }[],
          { merge: false }
        >();
      check(error);
      if (!data?.length) return null;
      const p = data[0].portfolios;
      const uploader = path.split('/')[0];
      if (p?.studios && /^[a-f0-9-]{36}$/i.test(uploader)) {
        const profile = await publicClient
          .from('profiles')
          .select('user_name')
          .eq('id', uploader)
          .maybeSingle();
        if (profile.data?.user_name) return '@' + profile.data.user_name;
      }
      if (p?.photographers?.profiles?.user_name) return '@' + p.photographers.profiles.user_name;
      return p?.studios?.name ?? p?.photographers?.display_name ?? 'FrameRoom';
    },
    async portfolio(id: string, photoId?: string) {
      const { data: portfolio, error } = await publicClient
        .from('portfolios')
        .select('*')
        .eq('id', id)
        .eq('status', 'published')
        .is('deleted_at', null)
        .maybeSingle();
      check(error);
      if (!portfolio) throw new ApiError(404, 'NOT_FOUND', 'portfolio_not_found');
      const providerType = portfolio.photographer_id ? 'photographer' : 'studio';
      const providerId = portfolio.photographer_id ?? portfolio.studio_id;
      const visibleImages = () =>
        publicClient
          .from('portfolio_images')
          .select('*,image_tags(tags(*))')
          .eq('portfolio_id', id)
          .eq('is_hidden', false);
      const related = visibleImages().order('sort_order').order('created_at').order('id');
      const [provider, images, focus] = await Promise.all([
        publicClient
          .from('providers')
          .select('id,display_name')
          .eq('id', providerId)
          .eq('type', providerType)
          .maybeSingle(),
        photoId ? related.neq('id', photoId).limit(6) : related,
        photoId ? visibleImages().eq('id', photoId).maybeSingle() : null,
      ]);
      check(provider.error);
      if (!provider.data) throw new ApiError(404, 'NOT_FOUND', 'portfolio_not_found');
      check(images.error);
      if (focus) check(focus.error);
      if (photoId && !focus?.data)
        throw new ApiError(404, 'NOT_FOUND', 'portfolio_image_not_found');
      const rows = focus?.data ? [focus.data, ...(images.data ?? [])] : (images.data ?? []);
      const linksSchema = z.array(
        z.object({ tags: z.union([tagSchema, z.array(tagSchema)]).nullish() }),
      );
      return portfolioDetailSchema.parse({
        portfolio: {
          ...(normalizeRow(portfolio) as object),
          ownerName: provider.data.display_name,
        },
        images: rows.map((image) => ({
          ...(normalizeRow(image) as object),
          source: image.source ?? null,
          licenseNote: image.license_note ?? null,
          url: buildPublicPortfolioImageUrl(
            env.SUPABASE_URL,
            image.storage_path,
            env.API_PUBLIC_ORIGIN,
          ),
          thumbnailUrl: buildPublicPortfolioThumbnailUrl(env.API_PUBLIC_ORIGIN, image.storage_path),
          tags: linksSchema
            .parse(normalizeRow(image.image_tags ?? []))
            .flatMap((link) =>
              Array.isArray(link.tags) ? link.tags : link.tags ? [link.tags] : [],
            ),
        })),
      });
    },
  };
}
