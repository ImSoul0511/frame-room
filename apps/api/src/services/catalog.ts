import { ApiError } from '../lib/errors.js';
import type { VerifyPortfolioUpload } from '../lib/portfolio-upload.js';
import * as repo from '../repositories/catalog.js';
import { findProfileByVerifiedEmail } from '../repositories/profiles.js';
import type { Transaction } from '../repositories/database.js';
import { rankedPhotoRow, type PhotoSearchArgs } from './photo-search.js';
import type {
  ExploreProvider,
  ExploreQuery,
  MyInvitation,
  MyStudio,
  OwnedPortfolio,
  OwnedService,
  PortfolioDetail,
  PortfolioImage,
  PortfolioImageInput,
  PortfolioImageEdit,
  PortfolioInput,
  PortfolioListQuery,
  PhotoListQuery,
  Provider,
  ProviderDetail,
  ProviderListQuery,
  ProviderLookup,
  PublicPortfolio,
  ServiceAddOn,
  ServiceAddOnInput,
  ServiceDetail,
  ServiceInput,
  Studio,
  StudioInput,
  StudioInvitation,
  StudioInvitationInput,
  StudioResource,
  StudioResourceInput,
  StudioTeamMember,
  Tag,
} from '../schemas/catalog.js';

/** Public media routes recheck portfolio visibility whenever the browser cache expires. */
export function buildPublicPortfolioImageUrl(
  supabaseUrl: string | undefined,
  storagePath: string | null | undefined,
  apiOrigin?: string,
  size?: 'preview',
): string | null {
  if (!storagePath) return null;
  if (apiOrigin) {
    const query = new URLSearchParams({ path: storagePath });
    if (size) query.set('size', size);
    return `${apiOrigin}/v1/portfolio-media?${query}`;
  }
  if (/^https?:\/\//i.test(storagePath)) return storagePath;
  if (!supabaseUrl) return storagePath;
  const base = supabaseUrl.replace(/\/+$/, '');
  const path = storagePath.replace(/^\/+/, '');
  return `${base}/storage/v1/object/public/portfolio-images/${path}`;
}

export const previewMaxSide = 1200;

export function discoveryPreview(
  apiOrigin: string | undefined,
  path: string,
  dimensions: { width?: number | null; height?: number | null },
) {
  const { width, height } = dimensions;
  if (!apiOrigin || !width || !height) return undefined;
  const longest = Math.max(width, height);
  // Smaller uploads can use the original directly without a second encoded copy.
  const resize = longest > previewMaxSide;
  return {
    url: buildPublicPortfolioImageUrl(undefined, path, apiOrigin, resize ? 'preview' : undefined)!,
    width: resize ? Math.max(1, Math.round((width * previewMaxSide) / longest)) : width,
  };
}

export function buildPublicPortfolioThumbnailUrl(
  apiOrigin: string | undefined,
  path: string | null | undefined,
): string | undefined {
  if (!apiOrigin || !path) return undefined;
  return `${apiOrigin}/v1/portfolio-media?${new URLSearchParams({ path, size: 'thumb' })}`;
}

/** Discovers public providers with cover URLs and pagination filters. */
export async function exploreProviders(
  tx: Transaction,
  query: ExploreQuery,
  supabaseUrl?: string,
  apiOrigin?: string,
): Promise<ExploreProvider[]> {
  const rows = await repo.discoverProviders(tx, query);
  return rows.map((row) => ({
    ...row,
    coverUrl: buildPublicPortfolioImageUrl(supabaseUrl, row.coverUrl, apiOrigin, 'preview'),
  }));
}

/** Lists visible public photographers or studios with filters and pagination. */
export async function listProviders(
  tx: Transaction,
  type: 'photographer' | 'studio',
  query: ProviderListQuery,
): Promise<Provider[]> {
  return repo.listProvidersByType(tx, type, query);
}

/** Returns public provider detail with active services, published portfolios, and visible reviews. */
export async function getProviderDetail(
  tx: Transaction,
  type: 'photographer' | 'studio',
  lookup: ProviderLookup,
  supabaseUrl?: string,
  apiOrigin?: string,
): Promise<ProviderDetail> {
  const provider =
    'id' in lookup
      ? await repo.findProviderById(tx, type, lookup.id)
      : 'userName' in lookup
        ? type === 'studio'
          ? await repo.findStudioByUserName(tx, lookup.userName)
          : await repo.findPhotographerByUserName(tx, lookup.userName)
        : singleDisplayNameMatch(await repo.findPhotographersByDisplayName(tx, lookup.displayName));
  if (!provider) {
    throw new ApiError(404, 'NOT_FOUND', `${type}_not_found`);
  }

  const { id } = provider;
  const [services, portfolios, reviews, cover] = await Promise.all([
    repo.listActiveServicesByProvider(tx, type, id),
    repo.listPublishedPortfoliosByProvider(tx, type, id),
    repo.listVisibleReviewsByProvider(tx, type, id),
    type === 'photographer'
      ? repo.findPhotographerProfileImages(tx, id)
      : repo.findStudioProfileImages(tx, id),
  ]);

  const tags = await repo.listTagsForPortfolios(
    tx,
    portfolios.map((item) => item.id),
  );
  return {
    provider,
    userName: cover?.userName ?? null,
    coverPath: cover?.coverPath ?? null,
    avatarPath: cover?.avatarPath ?? null,
    services,
    portfolios: portfolios.map((pf) => ({
      ...pf,
      ownerName: provider.displayName,
      tags: tags.filter((tag) => tag.portfolioId === pf.id),
      coverUrl: buildPublicPortfolioImageUrl(supabaseUrl, pf.coverUrl, apiOrigin, 'preview'),
    })),
    reviews,
  };
}

export function singleDisplayNameMatch<T>(matches: T[]): T | undefined {
  if (matches.length > 1)
    throw new ApiError(409, 'CONFLICT', 'photographer_display_name_ambiguous');
  return matches[0];
}

/** Lists all taxonomy tags ordered by kind and name. */
export async function getAllTags(tx: Transaction): Promise<Tag[]> {
  return repo.listTags(tx);
}

// ---------- 102b: Studios & Team ----------

/** Verifies that the caller is an active manager of the specified studio. */
export async function requireStudioManager(
  tx: Transaction,
  studioId: string,
  userId: string,
): Promise<void> {
  const ok = await repo.isStudioManager(tx, studioId, userId);
  if (!ok) {
    throw new ApiError(403, 'FORBIDDEN', 'studio_manager_required');
  }
}

export async function searchInvitablePhotographers(
  tx: Transaction,
  userId: string,
  studioId: string,
  search: { term: string } | { email: string },
) {
  await requireStudioManager(tx, studioId, userId);
  if ('term' in search) return repo.listInvitablePhotographers(tx, studioId, search);
  const profile = await findProfileByVerifiedEmail(tx, search.email);
  return profile ? repo.listInvitablePhotographers(tx, studioId, { userId: profile.userId }) : [];
}

export async function searchInvitableAccounts(
  tx: Transaction,
  userId: string,
  studioId: string,
  role: StudioInvitationInput['role'],
  search: { term: string } | { email: string },
) {
  await requireStudioManager(tx, studioId, userId);
  if ('term' in search) return repo.listInvitableAccounts(tx, studioId, role, search);
  const profile = await findProfileByVerifiedEmail(tx, search.email);
  return profile ? repo.listInvitableAccounts(tx, studioId, role, { userId: profile.userId }) : [];
}

/** Lists active studios where the caller is a member. */
export async function listMyStudios(tx: Transaction, userId: string): Promise<MyStudio[]> {
  return repo.listStudiosForUser(tx, userId);
}

/** Atomically creates a studio and adds the caller as its initial manager. */
export async function createStudio(
  tx: Transaction,
  userId: string,
  input: StudioInput,
): Promise<Studio> {
  if (!(await repo.isStudioProfessional(tx, userId)))
    throw new ApiError(403, 'FORBIDDEN', 'photographer_profile_required');
  const studio = await repo.insertStudio(tx, userId, input);
  await repo.insertStudioMember(tx, studio.id, userId, 'manager');
  return studio;
}

export async function studioHandleAvailability(
  tx: Transaction,
  userId: string,
  studioId: string,
  userName: string,
) {
  await requireStudioManager(tx, studioId, userId);
  return repo.studioHandleAvailability(tx, studioId, userName);
}

/** Updates mutable studio fields (current manager only). */
export async function updateStudio(
  tx: Transaction,
  userId: string,
  studioId: string,
  input: StudioInput | { userName: string },
): Promise<Studio> {
  await requireStudioManager(tx, studioId, userId);
  return repo.updateStudio(tx, studioId, input);
}

/** Lists team members of a studio (current manager only). */
export async function getStudioTeam(
  tx: Transaction,
  userId: string,
  studioId: string,
): Promise<StudioTeamMember[]> {
  await requireStudioManager(tx, studioId, userId);
  return repo.listStudioTeam(tx, studioId);
}

// ---------- 102c: Services ----------

export async function getServiceDetail(
  tx: Transaction,
  id: string,
  supabaseUrl?: string,
  apiOrigin?: string,
): Promise<ServiceDetail> {
  const detail = await repo.findActivePublicService(tx, id);
  if (!detail) throw new ApiError(404, 'NOT_FOUND', 'service_not_found');

  const [portfolios, addOns] = await Promise.all([
    repo.listPublicServicePortfolios(tx, id),
    repo.listActiveServiceAddOns(tx, id),
  ]);
  return {
    ...detail,
    portfolios: portfolios.map((portfolio) => ({
      ...portfolio,
      previews: portfolio.previews.map((photo) => ({
        ...photo,
        url: buildPublicPortfolioImageUrl(supabaseUrl, photo.url, apiOrigin, 'preview')!,
      })),
    })),
    addOns,
  };
}

async function saveServicePortfolios(
  tx: Transaction,
  service: OwnedService,
  portfolioIds: string[] | undefined,
): Promise<OwnedService> {
  if (portfolioIds === undefined) return service;
  if (!(await repo.replaceServicePortfolios(tx, service.id, portfolioIds))) {
    throw new ApiError(404, 'NOT_FOUND', 'portfolio_not_found');
  }
  return { ...service, portfolioIds };
}

/** Resolves the caller's photographer profile id or throws 403 if missing. */
async function requirePhotographerId(tx: Transaction, userId: string): Promise<string> {
  const photographerId = await repo.findPhotographerIdByUser(tx, userId);
  if (!photographerId) {
    throw new ApiError(403, 'FORBIDDEN', 'photographer_profile_required');
  }
  return photographerId;
}

/** Verifies that the caller owns a provider record (either as the photographer or a studio manager). */
export async function assertProviderOwnership(
  tx: Transaction,
  userId: string,
  owner: { photographerId: string | null; studioId: string | null },
): Promise<void> {
  if (owner.photographerId) {
    const myPhotographerId = await repo.findPhotographerIdByUser(tx, userId);
    if (myPhotographerId !== owner.photographerId) {
      throw new ApiError(403, 'FORBIDDEN', 'not_resource_owner');
    }
    return;
  }
  if (owner.studioId) {
    await requireStudioManager(tx, owner.studioId, userId);
    return;
  }
  throw new ApiError(403, 'FORBIDDEN', 'not_resource_owner');
}

export async function requirePortfolioOwnership(tx: Transaction, userId: string, id: string) {
  const owner = await repo.findPortfolioOwnership(tx, id);
  if (!owner) throw new ApiError(404, 'NOT_FOUND', 'portfolio_not_found');
  await assertProviderOwnership(tx, userId, owner);
}

/** Lists non-deleted services owned by the caller or their managed studios. */
export async function listMyServices(tx: Transaction, userId: string): Promise<OwnedService[]> {
  return repo.listOwnedServices(tx, userId);
}

/** Creates a personal photographer service. */
export async function createPersonalService(
  tx: Transaction,
  userId: string,
  input: ServiceInput,
): Promise<OwnedService> {
  const photographerId = await requirePhotographerId(tx, userId);
  const service = await repo.insertPersonalService(tx, photographerId, input);
  return saveServicePortfolios(tx, service, input.portfolioIds);
}

/** Creates a service owned by a studio (current manager only). */
export async function createStudioService(
  tx: Transaction,
  userId: string,
  studioId: string,
  input: ServiceInput,
): Promise<OwnedService> {
  await requireStudioManager(tx, studioId, userId);
  const service = await repo.insertStudioService(tx, studioId, input);
  return saveServicePortfolios(tx, service, input.portfolioIds);
}

/** Updates an owned photographer or studio service. */
export async function updateService(
  tx: Transaction,
  userId: string,
  serviceId: string,
  input: ServiceInput,
): Promise<OwnedService> {
  const existing = await repo.findServiceOwnership(tx, serviceId);
  if (!existing) {
    throw new ApiError(404, 'NOT_FOUND', 'service_not_found');
  }
  await assertProviderOwnership(tx, userId, existing);
  const service = await repo.updateService(tx, serviceId, input);
  return saveServicePortfolios(tx, service, input.portfolioIds);
}

/** Soft-deletes an owned service and marks it inactive. */
export async function deleteService(
  tx: Transaction,
  userId: string,
  serviceId: string,
): Promise<void> {
  const existing = await repo.findServiceOwnership(tx, serviceId);
  if (!existing) {
    throw new ApiError(404, 'NOT_FOUND', 'service_not_found');
  }
  await assertProviderOwnership(tx, userId, existing);
  await repo.softDeleteService(tx, serviceId);
}

// ---------- 102d: Portfolios & Images ----------

/** Lists non-deleted portfolios owned by the caller or their managed studios. */
export async function listMyPortfolios(
  tx: Transaction,
  userId: string,
  ownerUrl: (path: string) => Promise<string>,
): Promise<OwnedPortfolio[]> {
  const portfolios = await repo.listOwnedPortfolios(tx, userId);
  const tags = await repo.listTagsForPortfolios(
    tx,
    portfolios.map((item) => item.id),
  );
  return Promise.all(
    portfolios.map(async (portfolio) => ({
      ...portfolio,
      coverUrl:
        portfolio.coverUrl && !/^https?:\/\//i.test(portfolio.coverUrl)
          ? await ownerUrl(portfolio.coverUrl)
          : portfolio.coverUrl,
      tags: tags.filter((tag) => tag.portfolioId === portfolio.id),
    })),
  );
}

/** Lists individual visible photos; tag filters apply to the photo itself. */
export async function listDiscoveryPhotos(
  tx: Transaction,
  query: PhotoListQuery,
  supabaseUrl?: string,
  apiOrigin?: string,
) {
  const rows = await repo.listDiscoveryPhotos(tx, query);
  return rows.map((row) => ({
    ...row,
    url: buildPublicPortfolioImageUrl(supabaseUrl, row.url, apiOrigin)!,
    preview: discoveryPreview(apiOrigin, row.url, row),
    thumbnailUrl: buildPublicPortfolioThumbnailUrl(apiOrigin, row.url),
  }));
}

export function mapRankedPhoto(input: unknown, supabaseUrl?: string, apiOrigin?: string) {
  const row = rankedPhotoRow.parse(input);
  return {
    id: row.id,
    portfolioId: row.portfolioId,
    width: row.width,
    height: row.height,
    caption: row.caption,
    ownerName: row.ownerName,
    tags: row.tags,
    url: buildPublicPortfolioImageUrl(supabaseUrl, row.storagePath, apiOrigin)!,
    preview: discoveryPreview(apiOrigin, row.storagePath, row),
    thumbnailUrl: buildPublicPortfolioThumbnailUrl(apiOrigin, row.storagePath),
  };
}

export async function searchDiscoveryPhotos(
  tx: Transaction,
  args: PhotoSearchArgs,
  supabaseUrl?: string,
  apiOrigin?: string,
) {
  const rows = await repo.searchDiscoveryPhotos(tx, [
    args.keyword,
    args.query_embedding,
    args.embedding_model,
    args.genre_filter,
    args.city_names,
    args.tag_slugs,
    args.photographer_filter,
    args.studio_filter,
    args.order_by,
    args.page_limit,
    args.page_offset,
  ]);
  return rows.map((row) => mapRankedPhoto(row, supabaseUrl, apiOrigin));
}

export async function listPublicPortfolios(
  tx: Transaction,
  query: PortfolioListQuery,
  supabaseUrl?: string,
  apiOrigin?: string,
): Promise<PublicPortfolio[]> {
  const rows = await repo.listPublicPortfolios(tx, query);
  const tags = await repo.listTagsForPortfolios(
    tx,
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    ...row,
    coverUrl: buildPublicPortfolioImageUrl(supabaseUrl, row.coverUrl, apiOrigin, 'preview'),
    tags: tags.filter((tag) => tag.portfolioId === row.id),
  }));
}

/** Returns a published portfolio's details, visible images, and batched image tags. */
export async function getPortfolioDetail(
  tx: Transaction,
  portfolioId: string,
  supabaseUrl?: string,
  options: {
    ownerId?: string;
    apiOrigin?: string;
    ownerUrls?: (paths: string[]) => Promise<Map<string, { url: string; thumbnailUrl?: string }>>;
    photoId?: string;
  } = {},
): Promise<PortfolioDetail> {
  const { ownerId, apiOrigin, ownerUrls, photoId } = options;
  const portfolio = await repo.findPortfolioById(tx, portfolioId);
  if (!portfolio || (!ownerId && portfolio.status !== 'published')) {
    throw new ApiError(404, 'NOT_FOUND', 'portfolio_not_found');
  }

  if (ownerId) await assertProviderOwnership(tx, ownerId, portfolio);
  const visible = ownerId || (await repo.isPortfolioProviderVisible(tx, portfolio));
  if (!visible) {
    throw new ApiError(404, 'NOT_FOUND', 'portfolio_not_found');
  }

  const imageRows = await repo.listPortfolioImages(tx, portfolioId, photoId);
  if (photoId && !imageRows.some((image) => image.id === photoId))
    throw new ApiError(404, 'NOT_FOUND', 'portfolio_image_not_found');
  const signed = await ownerUrls?.(
    imageRows.map((row) => row.storagePath).filter((path) => !/^https?:\/\//i.test(path)),
  );
  const tagsByImage = await repo.listTagsForImages(
    tx,
    imageRows.map((img) => img.id),
  );

  const images: PortfolioImage[] = imageRows.map((img) => {
    const privateUrls = signed?.get(img.storagePath);
    return {
      ...img,
      url:
        privateUrls?.url ?? buildPublicPortfolioImageUrl(supabaseUrl, img.storagePath, apiOrigin),
      thumbnailUrl: ownerUrls
        ? privateUrls?.thumbnailUrl
        : buildPublicPortfolioThumbnailUrl(apiOrigin, img.storagePath),
      tags: tagsByImage.get(img.id) ?? [],
    };
  });

  return {
    portfolio,
    images,
  };
}

/** Creates a personal photographer portfolio. */
export async function createPersonalPortfolio(
  tx: Transaction,
  userId: string,
  input: PortfolioInput,
): Promise<OwnedPortfolio> {
  const photographerId = await requirePhotographerId(tx, userId);
  return repo.insertPersonalPortfolio(tx, photographerId, input);
}

/** Creates a portfolio owned by a studio (current manager only). */
export async function createStudioPortfolio(
  tx: Transaction,
  userId: string,
  studioId: string,
  input: PortfolioInput,
): Promise<OwnedPortfolio> {
  await requireStudioManager(tx, studioId, userId);
  return repo.insertStudioPortfolio(tx, studioId, input);
}

/** Updates an owned photographer or studio portfolio. */
export async function updatePortfolio(
  tx: Transaction,
  userId: string,
  portfolioId: string,
  input: PortfolioInput,
): Promise<OwnedPortfolio> {
  const existing = await repo.findPortfolioOwnership(tx, portfolioId);
  if (!existing) {
    throw new ApiError(404, 'NOT_FOUND', 'portfolio_not_found');
  }
  await assertProviderOwnership(tx, userId, existing);
  if (existing.status === 'hidden') throw new ApiError(409, 'CONFLICT', 'portfolio_moderated');
  if (input.status === 'published' && existing.status !== 'published') {
    assertUniquePhoto(await repo.matchesAnotherPortfolioOwner(tx, portfolioId));
  }
  return repo.updatePortfolio(tx, portfolioId, input);
}

/** Soft-deletes an owned portfolio. */
export async function deletePortfolio(
  tx: Transaction,
  userId: string,
  portfolioId: string,
): Promise<void> {
  const existing = await repo.findPortfolioOwnership(tx, portfolioId);
  if (!existing) {
    throw new ApiError(404, 'NOT_FOUND', 'portfolio_not_found');
  }
  await assertProviderOwnership(tx, userId, existing);
  await repo.softDeletePortfolio(tx, portfolioId);
}

/** Attaches an uploaded image with provenance metadata and optional tags to an owned portfolio. */
function assertUniquePhoto(match: boolean | 'similar') {
  if (match)
    throw new ApiError(
      409,
      'CONFLICT',
      match === 'similar' ? 'similar_portfolio_image' : 'duplicate_portfolio_image',
    );
}
export async function addPortfolioImage(
  tx: Transaction,
  userId: string,
  portfolioId: string,
  input: PortfolioImageInput,
  verifyUpload: VerifyPortfolioUpload,
  supabaseUrl?: string,
  apiOrigin?: string,
): Promise<PortfolioImage> {
  const existing = await repo.findPortfolioOwnership(tx, portfolioId);
  if (!existing) {
    throw new ApiError(404, 'NOT_FOUND', 'portfolio_not_found');
  }
  await assertProviderOwnership(tx, userId, existing);

  const prefix = `${userId}/${portfolioId}/`;
  const fileName = input.storagePath.slice(prefix.length);
  if (!input.storagePath.startsWith(prefix) || !/^[a-zA-Z0-9-]+\.webp$/.test(fileName)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'invalid_storage_path');
  }

  const uniqueTagIds = [...new Set(input.tagIds)];
  if (uniqueTagIds.length > 0) {
    const foundCount = await repo.countExistingTags(tx, uniqueTagIds);
    if (foundCount !== uniqueTagIds.length) {
      throw new ApiError(404, 'NOT_FOUND', 'tag_not_found');
    }
  }

  // The expiry worker takes the same row lock before removing an abandoned object.
  await repo.lockPendingPortfolioUpload(tx, input.storagePath);
  const dimensions = await verifyUpload(input.storagePath);
  assertUniquePhoto(
    await repo.matchesAnotherPortfolioOwner(tx, portfolioId, {
      ...dimensions,
      storagePath: input.storagePath,
    }),
  );
  const image = await repo.insertPortfolioImage(tx, portfolioId, { ...input, ...dimensions });
  if (uniqueTagIds.length > 0) {
    await repo.replacePortfolioImageTags(tx, image.id, uniqueTagIds);
  }
  const tags = uniqueTagIds.length > 0 ? await repo.listTagsForImage(tx, image.id) : [];

  return {
    ...image,
    url: buildPublicPortfolioImageUrl(supabaseUrl, image.storagePath, apiOrigin),
    tags,
  };
}

export async function removePortfolioImage(tx: Transaction, userId: string, imageId: string) {
  const existing = await repo.findPortfolioImageOwnership(tx, imageId);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'portfolio_image_not_found');
  await assertProviderOwnership(tx, userId, existing);
  await tx.execute('update portfolio_images set is_hidden=true where id=$1', [imageId]);
}

/** Make a visible owned image the cover without altering the underlying storage object. */
export async function setPortfolioCover(tx: Transaction, userId: string, imageId: string) {
  const existing = await repo.findPortfolioImageOwnership(tx, imageId);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'portfolio_image_not_found');
  await assertProviderOwnership(tx, userId, existing);
  if (existing.status === 'hidden') throw new ApiError(409, 'CONFLICT', 'portfolio_moderated');
  await repo.setPortfolioCover(tx, existing.id, imageId);
}

export async function movePortfolioImage(
  tx: Transaction,
  userId: string,
  imageId: string,
  direction: 'earlier' | 'later',
) {
  const existing = await repo.findPortfolioImageOwnership(tx, imageId);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'portfolio_image_not_found');
  await assertProviderOwnership(tx, userId, existing);
  if (existing.status === 'hidden') throw new ApiError(409, 'CONFLICT', 'portfolio_moderated');
  await repo.movePortfolioImage(tx, existing.id, imageId, direction);
}

/** Edits the specified fields and only replaces manual tags when explicitly supplied. */
export async function editPortfolioImage(
  tx: Transaction,
  userId: string,
  imageId: string,
  input: PortfolioImageEdit,
): Promise<Tag[]> {
  const existing = await repo.findPortfolioImageOwnership(tx, imageId);
  if (!existing) {
    throw new ApiError(404, 'NOT_FOUND', 'portfolio_image_not_found');
  }
  await assertProviderOwnership(tx, userId, existing);

  if (existing.status === 'hidden') throw new ApiError(409, 'CONFLICT', 'portfolio_moderated');
  const uniqueTagIds = [...new Set(input.tagIds)];
  if (uniqueTagIds.length > 0) {
    const foundCount = await repo.countExistingTags(tx, uniqueTagIds);
    if (foundCount !== uniqueTagIds.length) {
      throw new ApiError(404, 'NOT_FOUND', 'tag_not_found');
    }
  }

  if (input.caption !== undefined || input.provenance !== undefined)
    await repo.editPortfolioImageDetails(tx, imageId, input);
  if (input.tagIds !== undefined) await repo.replacePortfolioImageTags(tx, imageId, uniqueTagIds);
  return repo.listTagsForImage(tx, imageId);
}

// ---------- 102e: Invitations, Members, Resources & Add-ons ----------

/** Lists pending studio invitations addressed to the caller. */
export async function listMyInvitations(tx: Transaction, userId: string): Promise<MyInvitation[]> {
  if (!(await repo.isStudioProfessional(tx, userId))) return [];
  return repo.listPendingInvitationsForUser(tx, userId);
}

export async function getStudioInvitations(tx: Transaction, userId: string, studioId: string) {
  await requireStudioManager(tx, studioId, userId);
  return repo.listStudioInvitations(tx, studioId);
}

/** Invites an account to join a studio (current manager only). */
export async function createStudioInvitation(
  tx: Transaction,
  userId: string,
  studioId: string,
  input: StudioInvitationInput,
): Promise<StudioInvitation> {
  await repo.lockStudioMembers(tx, studioId);
  await requireStudioManager(tx, studioId, userId);

  const target =
    input.userId !== undefined
      ? await repo.findStudioInvitee(tx, input.userId)
      : {
          userId: await repo.findPhotographerUserId(tx, input.photographerId),
          photographerId: input.photographerId,
        };
  if (!target?.userId || !(await repo.isStudioProfessional(tx, target.userId)))
    throw new ApiError(
      404,
      'NOT_FOUND',
      input.photographerId ? 'photographer_not_found' : 'studio_invitee_not_found',
    );
  if (input.role === 'photographer' && !target.photographerId)
    throw new ApiError(422, 'UNPROCESSABLE', 'photographer_profile_required');

  const alreadyMember = await repo.isStudioMember(tx, studioId, target.userId);
  if (alreadyMember) {
    throw new ApiError(409, 'CONFLICT', 'already_studio_member');
  }

  const alreadyInvited = await repo.hasPendingStudioInvitation(tx, studioId, target.userId);
  if (alreadyInvited) {
    throw new ApiError(409, 'CONFLICT', 'invitation_already_pending');
  }

  return repo.insertStudioInvitation(tx, studioId, userId, {
    recipientUserId: target.userId,
    photographerId: target.photographerId,
    role: input.role,
  });
}

/** Atomically accepts/declines (recipient) or revokes (studio manager) a pending invitation. */
export async function respondToInvitation(
  tx: Transaction,
  userId: string,
  invitationId: string,
  status: 'accepted' | 'declined' | 'revoked',
): Promise<StudioInvitation> {
  const invitation = await repo.findInvitationWithRecipient(tx, invitationId);
  if (!invitation) {
    throw new ApiError(404, 'NOT_FOUND', 'invitation_not_found');
  }
  await repo.lockStudioMembers(tx, invitation.studioId);

  if (status === 'revoked') {
    await requireStudioManager(tx, invitation.studioId, userId);
  } else if (invitation.recipientUserId !== userId) {
    throw new ApiError(403, 'FORBIDDEN', 'not_invitation_recipient');
  } else if (!(await repo.isStudioProfessional(tx, userId))) {
    throw new ApiError(403, 'FORBIDDEN', 'photographer_profile_required');
  } else if (status === 'accepted' && invitation.role === 'photographer') {
    const recipient = await repo.findStudioInvitee(tx, userId);
    if (!recipient?.photographerId || recipient.photographerId !== invitation.photographerId) {
      throw new ApiError(403, 'FORBIDDEN', 'photographer_profile_required');
    }
  }

  const updated = await repo.respondPendingInvitation(tx, invitationId, status);
  if (!updated) {
    throw new ApiError(409, 'CONFLICT', 'invitation_not_pending');
  }

  if (status === 'accepted') {
    await repo.insertStudioMember(tx, invitation.studioId, userId, invitation.role);
  }

  return updated;
}

/** Updates a studio member's role under an advisory lock while protecting the last manager. */
export async function updateStudioMemberRole(
  tx: Transaction,
  callerUserId: string,
  studioId: string,
  targetUserId: string,
  role: 'manager' | 'photographer',
): Promise<StudioTeamMember> {
  await repo.lockStudioMembers(tx, studioId);
  await requireStudioManager(tx, studioId, callerUserId);

  const currentRole = await repo.findStudioMemberRole(tx, studioId, targetUserId);
  if (!currentRole) {
    throw new ApiError(404, 'NOT_FOUND', 'studio_member_not_found');
  }

  if (currentRole === 'manager' && role !== 'manager') {
    if (!(await repo.hasOtherStudioManager(tx, studioId, targetUserId))) {
      throw new ApiError(409, 'CONFLICT', 'last_manager_protected');
    }
  }

  if (role === 'photographer' && !(await repo.findPhotographerIdByUser(tx, targetUserId))) {
    throw new ApiError(422, 'UNPROCESSABLE', 'photographer_profile_required');
  }

  return repo.updateStudioMemberRole(tx, studioId, targetUserId, role);
}

/** Removes a studio member under an advisory lock while protecting the last manager and active bookings. */
export async function removeStudioMember(
  tx: Transaction,
  callerUserId: string,
  studioId: string,
  targetUserId: string,
): Promise<void> {
  await repo.lockStudioMembers(tx, studioId);
  if (callerUserId !== targetUserId) await requireStudioManager(tx, studioId, callerUserId);

  const currentRole = await repo.findStudioMemberRole(tx, studioId, targetUserId);
  if (!currentRole) {
    throw new ApiError(404, 'NOT_FOUND', 'studio_member_not_found');
  }

  if (currentRole === 'manager') {
    if (!(await repo.hasOtherStudioManager(tx, studioId, targetUserId))) {
      throw new ApiError(409, 'CONFLICT', 'last_manager_protected');
    }
  }

  const hasActiveBookings = await repo.hasActiveStudioBookingAssignments(
    tx,
    studioId,
    targetUserId,
  );
  if (hasActiveBookings) {
    throw new ApiError(409, 'CONFLICT', 'active_booking_assignments');
  }

  await repo.deleteStudioMember(tx, studioId, targetUserId);
}

/** Lists non-deleted resources of a studio (current manager only). */
export async function listStudioResources(
  tx: Transaction,
  userId: string,
  studioId: string,
): Promise<StudioResource[]> {
  await requireStudioManager(tx, studioId, userId);
  return repo.listStudioResources(tx, studioId);
}

/** Creates a studio resource (current manager only). */
export async function createStudioResource(
  tx: Transaction,
  userId: string,
  studioId: string,
  input: StudioResourceInput,
): Promise<StudioResource> {
  await requireStudioManager(tx, studioId, userId);
  return repo.insertStudioResource(tx, studioId, input);
}

/** Updates a studio resource (current manager only). */
export async function updateStudioResource(
  tx: Transaction,
  userId: string,
  resourceId: string,
  input: StudioResourceInput,
): Promise<StudioResource> {
  const studioId = await repo.findResourceStudioId(tx, resourceId);
  if (!studioId) {
    throw new ApiError(404, 'NOT_FOUND', 'resource_not_found');
  }
  await requireStudioManager(tx, studioId, userId);
  return repo.updateStudioResource(tx, resourceId, input);
}

/** Soft-deletes a studio resource (current manager only). */
export async function deleteStudioResource(
  tx: Transaction,
  userId: string,
  resourceId: string,
): Promise<void> {
  const studioId = await repo.findResourceStudioId(tx, resourceId);
  if (!studioId) {
    throw new ApiError(404, 'NOT_FOUND', 'resource_not_found');
  }
  await requireStudioManager(tx, studioId, userId);
  await repo.softDeleteStudioResource(tx, resourceId);
}

/** Lists active add-ons for an active service belonging to a visible provider. */
export async function listServiceAddOns(
  tx: Transaction,
  serviceId: string,
): Promise<ServiceAddOn[]> {
  const addOns = await repo.listActivePublicServiceAddOns(tx, serviceId);
  if (!addOns) {
    throw new ApiError(404, 'NOT_FOUND', 'service_not_found');
  }
  return addOns;
}

/** Creates an add-on for an owned service. */
export async function listOwnedAddOns(tx: Transaction, userId: string, serviceId: string) {
  const service = await repo.findServiceOwnership(tx, serviceId);
  if (!service) throw new ApiError(404, 'NOT_FOUND', 'service_not_found');
  await assertProviderOwnership(tx, userId, service);
  return repo.listOwnedServiceAddOns(tx, serviceId);
}

export async function updateServiceAddOn(
  tx: Transaction,
  userId: string,
  serviceId: string,
  addOnId: string,
  input: ServiceAddOnInput,
) {
  const service = await repo.findServiceOwnership(tx, serviceId);
  if (!service) throw new ApiError(404, 'NOT_FOUND', 'service_not_found');
  await assertProviderOwnership(tx, userId, service);
  const result = await repo.updateServiceAddOn(tx, serviceId, addOnId, input);
  if (!result) throw new ApiError(404, 'NOT_FOUND', 'not_found');
  return result;
}

export async function createServiceAddOn(
  tx: Transaction,
  userId: string,
  serviceId: string,
  input: ServiceAddOnInput,
): Promise<ServiceAddOn> {
  const service = await repo.findServiceOwnership(tx, serviceId);
  if (!service) {
    throw new ApiError(404, 'NOT_FOUND', 'service_not_found');
  }
  await assertProviderOwnership(tx, userId, service);
  return repo.insertServiceAddOn(tx, serviceId, input);
}
