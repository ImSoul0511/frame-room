import type { PortfolioFingerprint } from '../lib/portfolio-upload.js';
import type { Transaction } from './database.js';
import { lookupEmailSchema } from '@frameroom/shared';
import { provinceNames } from '../lib/provinces.js';
import type {
  ExploreProvider,
  ExploreQuery,
  MyInvitation,
  MyStudio,
  OwnedPortfolio,
  OwnedService,
  PortfolioImage,
  PortfolioImageInput,
  PortfolioInput,
  PortfolioListQuery,
  PhotoListQuery,
  Provider,
  ProviderListQuery,
  PublicPortfolio,
  PublicReview,
  Service,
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
import { photoPageWindow, packageFilters } from '../schemas/catalog.js';

export type PortfolioImageRow = Omit<PortfolioImage, 'url' | 'tags'>;

/** Coerces Postgres numeric/bigint string columns into JS numbers to satisfy providerSchema. */
function coerceProvider(row: Provider): Provider {
  return {
    ...row,
    genres: row.genres ?? [],
    styles: row.styles ?? [],
    priceFrom: row.priceFrom === null ? null : Number(row.priceFrom),
    ratingAvg: row.ratingAvg === null ? null : Number(row.ratingAvg),
    reviewCount: Number(row.reviewCount ?? 0),
  };
}

/** Coerces a provider row with an optional cover image path for explore cards. */
function coerceExploreProvider(row: ExploreProvider): ExploreProvider {
  return {
    ...coerceProvider(row),
    coverUrl: row.coverUrl ?? null,
  };
}

/** Coerces Postgres integer/numeric columns into JS numbers for serviceSchema. */
function coerceService(row: Service): Service {
  return {
    ...row,
    durationMinutes: Number(row.durationMinutes),
    price: Number(row.price),
    photoCount: Number(row.photoCount),
    retouchedCount: Number(row.retouchedCount),
  };
}

/** Coerces Postgres integer/numeric columns into JS numbers for ownedServiceSchema. */
function coerceOwnedService(row: OwnedService): OwnedService {
  return {
    ...coerceService(row),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Coerces Postgres numeric/integer price column into a JS number for serviceAddOnSchema. */
function coerceServiceAddOn(row: ServiceAddOn): ServiceAddOn {
  return {
    ...row,
    price: Number(row.price),
  };
}

/**
 * Defense-in-depth visibility guard on top of the public.providers view:
 * guarantees hidden photographers and hidden or soft-deleted studios are never exposed.
 */
const VISIBLE_PROVIDER_SQL = `(
  (p.type = 'photographer' and exists (
    select 1 from photographers ph where ph.id = p.id and ph.is_hidden = false
  ))
  or
  (p.type = 'studio' and exists (
    select 1 from studios st where st.id = p.id and st.is_hidden = false and st.deleted_at is null
  ))
)`;

function providerSearchCondition(term: string, parameter: number) {
  const value = `lower($${parameter})`;
  if (lookupEmailSchema.safeParse(term).success) {
    return `((p.type = 'photographer' and exists (
      select 1 from photographers ph where ph.id = p.id and lower(ph.contact_email) = ${value}
    )) or (p.type = 'studio' and exists (
      select 1 from studios st where st.id = p.id and lower(st.contact_email) = ${value}
    )))`;
  }
  return `(trim(private.photo_search_text($${parameter})) <> '' and (strpos(private.photo_search_text(array_to_string(p.styles,' ')),private.photo_search_text($${parameter})) > 0 or strpos(private.photo_search_text(p.display_name), private.photo_search_text($${parameter})) > 0 or (p.type = 'photographer' and exists (
    select 1 from photographers ph join profiles pr on pr.id = ph.user_id where ph.id = p.id
      and (strpos(lower(pr.user_name), ltrim(${value},'@')) > 0 or strpos(private.photo_search_text(pr.display_name), private.photo_search_text($${parameter})) > 0)
  )) or (p.type = 'studio' and exists (
    select 1 from studios st where st.id=p.id and strpos(st.user_name,ltrim(${value},'@')) > 0
  ))))`;
}

function providerSource(query: ExploreQuery, params: unknown[]) {
  const filters = packageFilters(query);
  if (!filters) return 'providers';
  const placeholders = Object.values(filters).map((value) => '$' + params.push(value));
  return 'public.match_provider_packages(' + placeholders.join(',') + ',null)';
}

/** Queries visible public providers for GET /v1/explore with filters, pagination, and cover image. */
export async function discoverProviders(
  tx: Transaction,
  query: ExploreQuery,
): Promise<ExploreProvider[]> {
  const conditions: string[] = [VISIBLE_PROVIDER_SQL];
  const params: unknown[] = [];

  const source = providerSource(query, params);
  if (query.city) {
    params.push(provinceNames(query.city).map((name) => name.toLocaleLowerCase('vi')));
    conditions.push(`lower(p.city) = any($${params.length}::text[])`);
  }
  if (query.district) {
    params.push(query.district);
    conditions.push(`lower(p.district) = lower($${params.length})`);
  }
  if (query.ratingMin !== undefined) {
    params.push(query.ratingMin);
    conditions.push(`p.rating_avg >= $${params.length}`);
  }
  if (query.q) conditions.push(providerSearchCondition(query.q, params.push(query.q)));

  const limitParam = params.push(query.pageSize);
  const offsetParam = params.push((query.page - 1) * query.pageSize);
  const where = `where ${conditions.join(' and ')}`;

  const rows = await tx.rows<ExploreProvider>(
    `select p.id, p.type, p.display_name, p.bio, p.city, p.district,
            p.genres, p.styles, p.price_from, p.rating_avg, p.review_count,
            cover.storage_path as cover_url, coalesce(pr.user_name, st.user_name) as user_name,
            coalesce(pr.avatar_path, st.avatar_path) as avatar_path,
            coalesce(ph.cover_path, st.cover_path) as cover_path
     from ${source} p
     left join photographers ph on p.type='photographer' and ph.id=p.id
     left join profiles pr on pr.id=ph.user_id
     left join studios st on p.type='studio' and st.id=p.id
     left join lateral (
       select pi.storage_path
       from portfolios pf
       join portfolio_images pi on pi.portfolio_id = pf.id and pi.is_hidden = false
       where pf.status = 'published'
         and pf.deleted_at is null
         and ((p.type = 'photographer' and pf.photographer_id = p.id)
           or (p.type = 'studio' and pf.studio_id = p.id))
       order by pf.published_at desc nulls last, pi.sort_order, pi.created_at
       limit 1
     ) cover on true
     ${where}
     order by ${query.sort === 'price' ? 'p.price_from asc nulls last,' : ''} p.rating_avg desc nulls last, p.review_count desc, p.display_name, p.id
     limit $${limitParam} offset $${offsetParam}`,
    params,
  );

  return rows.map(coerceExploreProvider);
}

/** Lists visible public providers by type with optional filters and pagination. */
export async function listProvidersByType(
  tx: Transaction,
  type: 'photographer' | 'studio',
  query: ProviderListQuery,
): Promise<Provider[]> {
  const conditions: string[] = ['p.type = $1', VISIBLE_PROVIDER_SQL];
  const params: unknown[] = [type];

  const source = providerSource(query, params);
  if (query.city) {
    params.push(provinceNames(query.city).map((name) => name.toLocaleLowerCase('vi')));
    conditions.push(`lower(p.city) = any($${params.length}::text[])`);
  }
  if (query.district) {
    params.push(query.district);
    conditions.push(`lower(p.district) = lower($${params.length})`);
  }

  if (query.q) conditions.push(providerSearchCondition(query.q, params.push(query.q)));
  if (query.ratingMin !== undefined)
    conditions.push(`p.rating_avg >= $${params.push(query.ratingMin)}`);

  const limitParam = params.push(query.pageSize);
  const offsetParam = params.push((query.page - 1) * query.pageSize);

  const rows = await tx.rows<Provider>(
    `select p.id, p.type, p.display_name, p.bio, p.city, p.district,
            p.genres, p.styles, p.price_from, p.rating_avg, p.review_count,
            coalesce(pr.user_name, st.user_name) as user_name, coalesce(pr.avatar_path, st.avatar_path) as avatar_path
     from ${source} p
     left join photographers ph on p.type = 'photographer' and ph.id = p.id
     left join profiles pr on pr.id = ph.user_id
     left join studios st on p.type = 'studio' and st.id = p.id
     where ${conditions.join(' and ')}
     order by ${query.sort === 'price' ? 'p.price_from asc nulls last,' : ''} p.rating_avg desc nulls last, p.review_count desc, p.display_name, p.id
     limit $${limitParam} offset $${offsetParam}`,
    params,
  );
  return rows.map(coerceProvider);
}

/** Finds a single visible provider by id and type. */
export async function findProviderById(
  tx: Transaction,
  type: 'photographer' | 'studio',
  id: string,
): Promise<Provider | undefined> {
  const row = await tx.optional<Provider>(
    `select p.id, p.type, p.display_name, p.bio, p.city, p.district,
            p.genres, p.styles, p.price_from, p.rating_avg, p.review_count
     from providers p
     where p.type = $1 and p.id = $2 and ${VISIBLE_PROVIDER_SQL}`,
    [type, id],
  );
  return row ? coerceProvider(row) : undefined;
}

export async function findStudioByUserName(tx: Transaction, userName: string) {
  const row = await tx.optional<Provider>(
    `select p.* from providers p join studios s on s.id=p.id
     where p.type='studio' and s.user_name=$1 and ${VISIBLE_PROVIDER_SQL}`,
    [userName],
  );
  return row ? coerceProvider(row) : undefined;
}

/** Resolves a unique public username through its photographer profile. */
export async function findPhotographerByUserName(tx: Transaction, userName: string) {
  const row = await tx.optional<Provider>(
    `select p.* from providers p
     join photographers ph on ph.id = p.id
     join profiles pr on pr.id = ph.user_id
     where p.type = 'photographer' and pr.user_name = $1 and ${VISIBLE_PROVIDER_SQL}`,
    [userName],
  );
  return row ? coerceProvider(row) : undefined;
}

/** Up to two matches distinguish an exact public name match from an ambiguous name. */
export async function findPhotographersByDisplayName(
  tx: Transaction,
  displayName: string,
): Promise<Provider[]> {
  const rows = await tx.rows<Provider>(
    `select p.id, p.type, p.display_name, p.bio, p.city, p.district,
            p.genres, p.styles, p.price_from, p.rating_avg, p.review_count
     from providers p
     where p.type = 'photographer' and p.display_name = $1 and ${VISIBLE_PROVIDER_SQL}
     limit 2`,
    [displayName],
  );
  return rows.map(coerceProvider);
}

/** Lists active, non-deleted services offered by a provider. */
export function findPhotographerProfileImages(tx: Transaction, id: string) {
  return tx.optional<{
    coverPath: string | null;
    avatarPath: string | null;
    userName?: string | null;
  }>(
    "select to_jsonb(p)->>'cover_path' as cover_path, pr.avatar_path, pr.user_name from photographers p join profiles pr on pr.id=p.user_id where p.id = $1 and not p.is_hidden",
    [id],
  );
}

export function findStudioProfileImages(tx: Transaction, id: string) {
  return tx.optional<{ coverPath: string | null; avatarPath: string | null; userName: string }>(
    `select s.user_name, to_jsonb(s)->>'cover_path' as cover_path, to_jsonb(s)->>'avatar_path' as avatar_path
     from studios s where s.id=$1 and not s.is_hidden and s.deleted_at is null`,
    [id],
  );
}

export async function listActiveServicesByProvider(
  tx: Transaction,
  type: 'photographer' | 'studio',
  providerId: string,
): Promise<Service[]> {
  const column = type === 'photographer' ? 'photographer_id' : 'studio_id';
  const rows = await tx.rows<Service>(
    `select id, name, description, genre, duration_minutes, price,
            photo_count, retouched_count, is_active, selection_quota, revision_limit, billing_unit, proofing_mode,
            delivery_days, highlights_days,
            to_jsonb(s)->'preview_days' as preview_days,
            to_jsonb(s)->'selection_days' as selection_days,
            owner_type, photographer_id, studio_id
     from services s
     where ${column} = $1 and is_active = true and deleted_at is null
     order by price, name`,
    [providerId],
  );
  return rows.map(coerceService);
}

/** Lists published, non-deleted portfolios owned by a provider with their cover image path. */
export async function listPublishedPortfoliosByProvider(
  tx: Transaction,
  type: 'photographer' | 'studio',
  providerId: string,
): Promise<PublicPortfolio[]> {
  const column = type === 'photographer' ? 'photographer_id' : 'studio_id';
  return tx.rows<PublicPortfolio>(
    `select pf.id, pf.title, pf.description, pf.genre, pf.status,
            pf.owner_type, pf.photographer_id, pf.studio_id,
            pf.published_at, pf.created_at, pf.updated_at,
            cover.storage_path as cover_url, coalesce(ph.display_name, st.name) as owner_name
     from portfolios pf
     left join photographers ph on ph.id = pf.photographer_id
     left join studios st on st.id = pf.studio_id
     left join lateral (
       select storage_path from portfolio_images
       where portfolio_id = pf.id and is_hidden = false
       order by sort_order, created_at limit 1
     ) cover on true
     where pf.${column} = $1 and pf.status = 'published' and pf.deleted_at is null
     order by pf.published_at desc nulls last, pf.created_at desc`,
    [providerId],
  );
}

/** Lists up to 20 visible reviews for a provider, joined with author display names. */
export async function listVisibleReviewsByProvider(
  tx: Transaction,
  type: 'photographer' | 'studio',
  providerId: string,
): Promise<PublicReview[]> {
  const column = type === 'photographer' ? 'photographer_id' : 'studio_id';
  const rows = await tx.rows<PublicReview>(
    `select r.id, r.booking_id, r.author_id,
            coalesce(pr.display_name, '') as author_name,
            r.photographer_id, r.studio_id, r.rating, r.comment,
            r.created_at, r.updated_at
     from reviews r
     left join profiles pr on pr.id = r.author_id
     where ${type === 'photographer' ? 'r.id in (select public.review_credits($1))' : `r.${column} = $1`} and r.is_hidden = false and r.deleted_at is null
     order by r.created_at desc
     limit 20`,
    [providerId],
  );
  return rows.map((r) => ({ ...r, rating: Number(r.rating) }));
}

/** Lists all taxonomy tags ordered by kind and name. */
export async function listTags(tx: Transaction): Promise<Tag[]> {
  return tx.rows<Tag>(`select id, name, slug, kind,
    coalesce(to_jsonb(tags)->'aliases', '[]'::jsonb) as aliases, to_jsonb(tags)->>'name_vi' as name_vi, to_jsonb(tags)->>'category' as category
    from tags where coalesce((to_jsonb(tags)->>'is_active')::boolean,true)
    order by kind, name`);
}

// ---------- 102b: Studios & Team ----------

// Preserve punctuation in usernames and ignore Vietnamese tone marks in display names.
function invitationMatch(includeProfile: boolean) {
  const normalized = 'trim(private.photo_search_text($2))';
  const nameMatch = (column: string) =>
    'strpos(private.photo_search_text(' + column + '),' + normalized + ') > 0';
  return (
    '(strpos(lower(pr.user_name), lower($2)) > 0 or (' +
    normalized +
    " <> '' and (" +
    [nameMatch('p.display_name'), ...(includeProfile ? [nameMatch('pr.display_name')] : [])].join(
      ' or ',
    ) +
    ')))'
  );
}

export function listInvitablePhotographers(
  tx: Transaction,
  studioId: string,
  search: { term: string } | { userId: string },
) {
  const condition = 'userId' in search ? 'p.user_id = $2' : invitationMatch(false);
  return tx.rows<{ id: string; displayName: string; userName: string }>(
    `select p.id, p.display_name, pr.user_name, pr.avatar_path from photographers p join profiles pr on pr.id = p.user_id
     where not p.is_hidden and ${condition}
       and not exists (select 1 from user_roles ur where ur.user_id=pr.id)
       and not exists (select 1 from studio_members m where m.studio_id=$1 and m.user_id=p.user_id)
       and not exists (select 1 from studio_invitations i where i.studio_id=$1 and i.recipient_user_id=p.user_id and i.status='pending')
     order by p.display_name, p.id limit 30`,
    [studioId, 'userId' in search ? search.userId : search.term],
  );
}

export function studioProfessionalSql(user: '$1' | 'pr.id') {
  return `(not exists (select 1 from user_roles ur where ur.user_id=${user})
    and (exists (select 1 from photographers ph where ph.user_id=${user} and not ph.is_hidden)
    or exists (select 1 from studio_members sm join studios st on st.id=sm.studio_id
               where sm.user_id=${user} and sm.role='manager' and st.deleted_at is null)))`;
}

export async function isStudioProfessional(tx: Transaction, userId: string) {
  const row = await tx.one<{ eligible: boolean }>(
    `select ${studioProfessionalSql('$1')} as eligible`,
    [userId],
  );
  return row.eligible;
}

export function listInvitableAccounts(
  tx: Transaction,
  studioId: string,
  role: StudioInvitationInput['role'],
  search: { term: string } | { userId: string },
) {
  const condition = 'userId' in search ? 'pr.id = $2' : invitationMatch(true);
  return tx.rows<{ id: string; displayName: string; userName: string }>(
    `select pr.id, pr.display_name, pr.user_name, pr.avatar_path
     from profiles pr join auth.users u on u.id=pr.id and u.email_confirmed_at is not null
     left join photographers p on p.user_id=pr.id and not p.is_hidden
     where ${condition} and ($3 <> 'photographer' or p.id is not null) and ${studioProfessionalSql('pr.id')}
       and not exists (select 1 from studio_members m where m.studio_id=$1 and m.user_id=pr.id)
       and not exists (select 1 from studio_invitations i where i.studio_id=$1 and i.recipient_user_id=pr.id and i.status='pending')
     order by pr.display_name, pr.id limit 30`,
    [studioId, 'userId' in search ? search.userId : search.term, role],
  );
}

/** Checks whether the caller is an active manager of a non-deleted studio. */
export async function isStudioManager(
  tx: Transaction,
  studioId: string,
  userId: string,
): Promise<boolean> {
  const row = await tx.optional<{ studioId: string }>(
    `select m.studio_id
     from studio_members m
     join studios s on s.id = m.studio_id
     where m.studio_id = $1
       and m.user_id = $2
       and m.role = 'manager'
       and s.deleted_at is null`,
    [studioId, userId],
  );
  return row !== undefined;
}

/** Lists active studios where the user is a member, including their role. */
export async function listStudiosForUser(tx: Transaction, userId: string): Promise<MyStudio[]> {
  return tx.rows<MyStudio>(
    `select s.id, s.name, s.user_name, s.description, s.city, s.district, s.address,
            s.genres::text[] as genres, s.created_by, s.is_hidden, s.created_at, s.updated_at, s.contact_email,
            to_jsonb(s)->>'avatar_path' as avatar_path, m.role
     from studios s
     join studio_members m on m.studio_id = s.id
     where m.user_id = $1 and s.deleted_at is null
     order by s.created_at desc`,
    [userId],
  );
}

/** Inserts a new studio row and returns the created record. */
export async function insertStudio(
  tx: Transaction,
  userId: string,
  input: StudioInput,
): Promise<Studio> {
  return tx.one<Studio>(
    `insert into studios (name, description, city, district, address, genres, created_by, contact_email, user_name)
     values ($1, $2, $3, $4, $5, $6::genre[], $7, $8, ${input.userName ? '$9' : 'default'})
     returning id, name, user_name, description, city, district, address,
               genres::text[] as genres, created_by, is_hidden, created_at, updated_at, contact_email`,
    [
      input.name,
      input.description,
      input.city,
      input.district,
      input.address,
      input.genres,
      userId,
      input.contactEmail ?? null,
      ...(input.userName ? [input.userName] : []),
    ],
  );
}

/** Inserts a member into studio_members with the given role (idempotent on conflict). */
export async function insertStudioMember(
  tx: Transaction,
  studioId: string,
  userId: string,
  role: 'manager' | 'photographer',
): Promise<void> {
  await tx.execute(
    `insert into studio_members (studio_id, user_id, role)
     values ($1, $2, $3::studio_member_role)
     on conflict (studio_id, user_id) do nothing`,
    [studioId, userId, role],
  );
}

export function studioHandleAvailability(tx: Transaction, studioId: string, userName: string) {
  return tx.one<{ available: boolean }>(
    'select not exists(select 1 from studios where user_name=$1 and id<>$2) as available',
    [userName, studioId],
  );
}

/** Updates mutable details of a non-deleted studio. */
export async function updateStudio(
  tx: Transaction,
  studioId: string,
  input: StudioInput | { userName: string },
): Promise<Studio> {
  if (!('name' in input))
    return tx.one<Studio>(
      'update studios set user_name=$2, updated_at=now() where id=$1 and deleted_at is null returning *',
      [studioId, input.userName],
    );
  return tx.one<Studio>(
    `update studios
     set name = $2, description = $3, city = $4, district = $5, user_name=coalesce($10,user_name),
         address = $6, genres = $7::genre[], contact_email = case when $9 then $8 else contact_email end, updated_at = now()
     where id = $1 and deleted_at is null
     returning id, name, user_name, description, city, district, address,
               genres::text[] as genres, created_by, is_hidden, created_at, updated_at, contact_email`,
    [
      studioId,
      input.name,
      input.description,
      input.city,
      input.district,
      input.address,
      input.genres,
      input.contactEmail ?? null,
      input.contactEmail !== undefined,
      input.userName ?? null,
    ],
  );
}

/** Lists all team members of a studio joined with their profile and photographer id. */
export async function listStudioTeam(
  tx: Transaction,
  studioId: string,
): Promise<StudioTeamMember[]> {
  return tx.rows<StudioTeamMember>(
    `select m.studio_id, m.user_id, m.role, m.joined_at,
            coalesce(pr.display_name, '') as display_name,
            coalesce(pr.user_name, '') as user_name,
            p.id as photographer_id, pr.avatar_path
     from studio_members m
     left join profiles pr on pr.id = m.user_id
     left join photographers p on p.user_id = m.user_id
     where m.studio_id = $1
     order by m.joined_at asc`,
    [studioId],
  );
}

// ---------- 102c: Services ----------

export async function findActivePublicService(tx: Transaction, id: string) {
  type PublicServiceRow = Service & { providerName: string; userName: string | null };
  const row = await tx.optional<PublicServiceRow>(
    `select s.*, coalesce(ph.display_name, st.name) as provider_name, coalesce(pr.user_name, st.user_name) as user_name
     from services s
     left join photographers ph on ph.id = s.photographer_id
     left join profiles pr on pr.id = ph.user_id
     left join studios st on st.id = s.studio_id
     where s.id = $1 and s.is_active and s.deleted_at is null
       and private.provider_visible(s.photographer_id, s.studio_id)`,
    [id],
  );
  if (!row) return undefined;
  const { providerName, userName, ...service } = row;
  return {
    service: coerceService(service),
    provider: {
      id: (service.photographerId ?? service.studioId)!,
      type: service.ownerType,
      displayName: providerName,
      userName: userName ?? null,
    },
  };
}

export function listPublicServicePortfolios(tx: Transaction, serviceId: string) {
  return tx.rows<ServiceDetail['portfolios'][number]>(
    `select p.id, p.title, p.description, coalesce(photos.previews, '[]'::jsonb) as previews
     from service_portfolios sp
     join services s on s.id = sp.service_id
     join portfolios p on p.id = sp.portfolio_id and p.owner_type = s.owner_type
       and p.photographer_id is not distinct from s.photographer_id
       and p.studio_id is not distinct from s.studio_id
     left join lateral (
       select jsonb_agg(jsonb_build_object('id', i.id, 'caption', i.caption, 'url', i.storage_path,
                                          'width', i.width, 'height', i.height)
                        order by i.sort_order, i.created_at, i.id) as previews
       from (
         select id, caption, storage_path, width, height, sort_order, created_at from portfolio_images
         where portfolio_id = p.id and not is_hidden
         order by sort_order, created_at, id limit 4
       ) i
     ) photos on true
     where sp.service_id = $1 and p.status = 'published' and p.deleted_at is null
       and s.is_active and s.deleted_at is null
       and private.provider_visible(s.photographer_id, s.studio_id)
     order by p.published_at desc nulls last, p.created_at desc, p.id`,
    [serviceId],
  );
}

export type ServiceOwnershipRow = {
  id: string;
  photographerId: string | null;
  studioId: string | null;
};

/** Finds the caller's photographer id by user_id, or undefined if they are not a photographer. */
export async function findPhotographerIdByUser(
  tx: Transaction,
  userId: string,
): Promise<string | undefined> {
  const row = await tx.optional<{ id: string }>('select id from photographers where user_id = $1', [
    userId,
  ]);
  return row?.id;
}

/** Lists all non-deleted services owned by the caller's photographer profile or managed studios. */
export async function listOwnedServices(tx: Transaction, userId: string): Promise<OwnedService[]> {
  const rows = await tx.rows<OwnedService>(
    `select s.id, s.name, s.description, s.genre, s.duration_minutes, s.price,
            s.photo_count, s.retouched_count, s.is_active, s.selection_quota, s.revision_limit, s.billing_unit, s.proofing_mode,
            s.delivery_days, s.highlights_days,
            to_jsonb(s)->'preview_days' as preview_days,
            to_jsonb(s)->'selection_days' as selection_days,
            s.owner_type, s.photographer_id, s.studio_id,
            s.created_at, s.updated_at,
            array(select sp.portfolio_id from service_portfolios sp
                  join portfolios p on p.id = sp.portfolio_id and p.deleted_at is null
                  where sp.service_id = s.id order by sp.portfolio_id) as portfolio_ids
     from services s
     where s.deleted_at is null
       and (
         s.photographer_id in (select id from photographers where user_id = $1)
         or s.studio_id in (
           select m.studio_id
           from studio_members m
           join studios st on st.id = m.studio_id
           where m.user_id = $1 and m.role = 'manager' and st.deleted_at is null
         )
       )
     order by s.created_at desc`,
    [userId],
  );
  return rows.map(coerceOwnedService);
}

export async function replaceServicePortfolios(
  tx: Transaction,
  serviceId: string,
  portfolioIds: string[],
): Promise<boolean> {
  await tx.execute('delete from service_portfolios where service_id = $1', [serviceId]);
  if (!portfolioIds.length) return true;
  const inserted = await tx.rows<{ portfolioId: string }>(
    `insert into service_portfolios (service_id, portfolio_id)
     select s.id, p.id from services s
     join portfolios p on p.id = any($2::uuid[]) and p.deleted_at is null
       and p.owner_type = s.owner_type
       and p.photographer_id is not distinct from s.photographer_id
       and p.studio_id is not distinct from s.studio_id
     where s.id = $1
     returning portfolio_id`,
    [serviceId, portfolioIds],
  );
  return inserted.length === portfolioIds.length;
}

/** Inserts a new personal photographer service. */
export async function insertPersonalService(
  tx: Transaction,
  photographerId: string,
  input: ServiceInput,
): Promise<OwnedService> {
  const row = await tx.one<OwnedService>(
    `insert into services (
       owner_type, photographer_id, studio_id, name, description, genre,
       duration_minutes, price, photo_count, retouched_count, is_active, selection_quota, revision_limit, billing_unit, proofing_mode,
       delivery_days, highlights_days, preview_days, selection_days
     )
     values ('photographer', $1, null, $2, $3, $4::genre, $5, $6, $7, $8, $9, $10, $11, coalesce($12,'package'), $13, $14, $15, $16, $17)
     returning id, name, description, genre, duration_minutes, price,
               photo_count, retouched_count, is_active, selection_quota, revision_limit, billing_unit, proofing_mode,
               delivery_days, highlights_days, preview_days, selection_days,
               owner_type, photographer_id, studio_id,
               created_at, updated_at`,
    [
      photographerId,
      input.name,
      input.description,
      input.genre,
      input.durationMinutes,
      input.price,
      input.photoCount,
      input.retouchedCount,
      input.isActive,
      input.selectionQuota ?? null,
      input.revisionLimit ?? null,
      input.billingUnit ?? null,
      input.proofingMode ?? null,
      input.deliveryDays ?? null,
      input.highlightsDays ?? null,
      input.previewDays ?? null,
      input.selectionDays ?? null,
    ],
  );
  return coerceOwnedService(row);
}

/** Inserts a new studio-owned service. */
export async function insertStudioService(
  tx: Transaction,
  studioId: string,
  input: ServiceInput,
): Promise<OwnedService> {
  const row = await tx.one<OwnedService>(
    `insert into services (
       owner_type, photographer_id, studio_id, name, description, genre,
       duration_minutes, price, photo_count, retouched_count, is_active, selection_quota, revision_limit, billing_unit, proofing_mode,
       delivery_days, highlights_days, preview_days, selection_days
     )
     values ('studio', null, $1, $2, $3, $4::genre, $5, $6, $7, $8, $9, $10, $11, coalesce($12,'package'), $13, $14, $15, $16, $17)
     returning id, name, description, genre, duration_minutes, price,
               photo_count, retouched_count, is_active, selection_quota, revision_limit, billing_unit, proofing_mode,
               delivery_days, highlights_days, preview_days, selection_days,
               owner_type, photographer_id, studio_id,
               created_at, updated_at`,
    [
      studioId,
      input.name,
      input.description,
      input.genre,
      input.durationMinutes,
      input.price,
      input.photoCount,
      input.retouchedCount,
      input.isActive,
      input.selectionQuota ?? null,
      input.revisionLimit ?? null,
      input.billingUnit ?? null,
      input.proofingMode ?? null,
      input.deliveryDays ?? null,
      input.highlightsDays ?? null,
      input.previewDays ?? null,
      input.selectionDays ?? null,
    ],
  );
  return coerceOwnedService(row);
}

/** Finds the ownership info of a non-deleted service. */
export async function findServiceOwnership(
  tx: Transaction,
  serviceId: string,
): Promise<ServiceOwnershipRow | undefined> {
  return tx.optional<ServiceOwnershipRow>(
    'select id, photographer_id, studio_id from services where id = $1 and deleted_at is null',
    [serviceId],
  );
}

/** Updates an existing non-deleted service. */
export async function updateService(
  tx: Transaction,
  serviceId: string,
  input: ServiceInput,
): Promise<OwnedService> {
  const row = await tx.one<OwnedService>(
    `update services
     set name = $2, description = $3, genre = $4::genre, duration_minutes = $5,
         price = $6, photo_count = $7, retouched_count = $8, is_active = $9,
         selection_quota = case when $14 then $10 else selection_quota end,
         revision_limit = case when $15 then $11 else revision_limit end,
         billing_unit = coalesce($12,billing_unit), proofing_mode = coalesce($13,proofing_mode),
         delivery_days = case when $18 then $16 else delivery_days end,
         highlights_days = case when $19 then $17 else highlights_days end,
         preview_days = case when $22 then $20 else preview_days end,
         selection_days = case when $23 then $21 else selection_days end,
         updated_at = now()
     where id = $1 and deleted_at is null
     returning id, name, description, genre, duration_minutes, price,
               photo_count, retouched_count, is_active, selection_quota, revision_limit, billing_unit, proofing_mode,
               delivery_days, highlights_days, preview_days, selection_days,
               owner_type, photographer_id, studio_id,
               created_at, updated_at`,
    [
      serviceId,
      input.name,
      input.description,
      input.genre,
      input.durationMinutes,
      input.price,
      input.photoCount,
      input.retouchedCount,
      input.isActive,
      input.selectionQuota ?? null,
      input.revisionLimit ?? null,
      input.billingUnit ?? null,
      input.proofingMode ?? null,
      input.selectionQuota !== undefined,
      input.revisionLimit !== undefined,
      input.deliveryDays ?? null,
      input.highlightsDays ?? null,
      input.deliveryDays !== undefined,
      input.highlightsDays !== undefined,
      input.previewDays ?? null,
      input.selectionDays ?? null,
      input.previewDays !== undefined,
      input.selectionDays !== undefined,
    ],
  );
  return coerceOwnedService(row);
}

/** Soft-deletes a service and marks it inactive. */
export async function softDeleteService(tx: Transaction, serviceId: string): Promise<void> {
  await tx.execute(
    'update services set deleted_at = now(), is_active = false, updated_at = now() where id = $1',
    [serviceId],
  );
}

// ---------- 102d: Portfolios & Images ----------

export type PortfolioOwnershipRow = {
  id: string;
  photographerId: string | null;
  studioId: string | null;
  status: 'draft' | 'published' | 'hidden';
  publishedAt: string | null;
};

/** Lists all non-deleted portfolios owned by the caller's photographer profile or managed studios. */
export async function listOwnedPortfolios(
  tx: Transaction,
  userId: string,
): Promise<OwnedPortfolio[]> {
  return tx.rows<OwnedPortfolio>(
    `select pf.id, pf.title, pf.description, pf.genre, pf.status,
            pf.owner_type, pf.photographer_id, pf.studio_id,
            pf.published_at, pf.created_at, pf.updated_at,
            coalesce(ph.display_name, st.name) as owner_name, cover.storage_path as cover_url
     from portfolios pf
     left join photographers ph on ph.id = pf.photographer_id
     left join studios st on st.id = pf.studio_id
     left join lateral (
       select storage_path from portfolio_images
       where portfolio_id = pf.id and not is_hidden and btrim(storage_path) <> ''
       order by sort_order, created_at, id limit 1
     ) cover on true
     where pf.deleted_at is null
       and (
         pf.photographer_id in (select id from photographers where user_id = $1)
         or pf.studio_id in (
           select m.studio_id
           from studio_members m
           join studios st on st.id = m.studio_id
           where m.user_id = $1 and m.role = 'manager' and st.deleted_at is null
         )
       )
     order by pf.created_at desc`,
    [userId],
  );
}

/** Lists published portfolios from visible providers with optional genre and tag slug filters. */
export async function listPublicPortfolios(
  tx: Transaction,
  query: PortfolioListQuery,
): Promise<PublicPortfolio[]> {
  const conditions: string[] = [
    "pf.status = 'published'",
    'pf.deleted_at is null',
    `((pf.photographer_id is not null and exists (
        select 1 from photographers ph where ph.id = pf.photographer_id and ph.is_hidden = false
      ))
      or (pf.studio_id is not null and exists (
        select 1 from studios st where st.id = pf.studio_id and st.is_hidden = false and st.deleted_at is null
      )))`,
  ];
  const params: unknown[] = [];

  if (query.genre) {
    params.push(query.genre);
    conditions.push(`pf.genre = $${params.length}::genre`);
  }
  if (query.city) {
    params.push(provinceNames(query.city).map((name) => name.toLocaleLowerCase('vi')));
    conditions.push(
      `exists (select 1 from providers p where ((p.type = 'photographer' and p.id = pf.photographer_id) or (p.type = 'studio' and p.id = pf.studio_id)) and lower(p.city) = any($${params.length}::text[]))`,
    );
  }
  if (query.q) {
    params.push(`%${query.q.replace(/[\\%_]/g, '\\$&')}%`);
    conditions.push(`(pf.title ilike $${params.length} or pf.description ilike $${params.length})`);
  }
  const tags = [...(query.tags ?? []), ...(query.tag ? [query.tag] : [])];
  if (tags.length) {
    params.push(tags.map((tag) => tag.toLowerCase()));
    conditions.push(
      `exists (
        select 1
        from portfolio_images pi
        join image_tags pit on pit.portfolio_image_id = pi.id
        join tags t on t.id = pit.tag_id
        where pi.portfolio_id = pf.id
          and pi.is_hidden = false
          and t.is_active
          and lower(t.slug) = any($${params.length}::text[])
      )`,
    );
  }

  const limitParam = params.push(query.pageSize);
  const offsetParam = params.push((query.page - 1) * query.pageSize);

  return tx.rows<PublicPortfolio>(
    `select pf.id, pf.title, pf.description, pf.genre, pf.status,
            pf.owner_type, pf.photographer_id, pf.studio_id,
            pf.published_at, pf.created_at, pf.updated_at,
            cover.storage_path as cover_url, coalesce(ph.display_name, st.name) as owner_name
     from portfolios pf
     left join photographers ph on ph.id = pf.photographer_id
     left join studios st on st.id = pf.studio_id
     left join lateral (
       select storage_path from portfolio_images
       where portfolio_id = pf.id and is_hidden = false
       order by sort_order, created_at limit 1
     ) cover on true
     where ${conditions.join(' and ')}
     order by ${query.sort === 'name' ? 'pf.title asc' : query.sort === 'oldest' ? 'pf.published_at asc nulls last, pf.created_at asc' : 'pf.published_at desc nulls last, pf.created_at desc'}, pf.id
     limit $${limitParam} offset $${offsetParam}`,
    params,
  );
}

export function searchDiscoveryPhotos(tx: Transaction, values: unknown[]) {
  return tx.rows(
    'select * from public.search_portfolio_photos($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
    values,
  );
}

export async function listDiscoveryPhotos(tx: Transaction, query: PhotoListQuery) {
  const conditions = [
    "pf.status = 'published'",
    'pf.deleted_at is null',
    'not pi.is_hidden',
    `((ph.id is not null and not ph.is_hidden) or (st.id is not null and not st.is_hidden and st.deleted_at is null))`,
  ];
  const params: unknown[] = [];
  if (query.photographerId)
    conditions.push(`pf.photographer_id = $${params.push(query.photographerId)}::uuid`);
  if (query.studioId) conditions.push(`pf.studio_id = $${params.push(query.studioId)}::uuid`);
  if (query.genre) conditions.push(`pf.genre = $${params.push(query.genre)}::genre`);
  if (query.city)
    conditions.push(
      `lower(coalesce(ph.city, st.city)) = any($${params.push(provinceNames(query.city).map((name) => name.toLocaleLowerCase('vi')))}::text[])`,
    );
  if (query.q) {
    const p = params.push(`%${query.q.replace(/[\\%_]/g, '\\$&')}%`);
    conditions.push(`pi.caption ilike $${p}`);
  }
  const tags = [...(query.tags ?? []), ...(query.tag ? [query.tag] : [])];
  if (tags.length)
    conditions.push(
      `exists (select 1 from image_tags it join tags t on t.id=it.tag_id where it.portfolio_image_id=pi.id and t.is_active and t.slug=any($${params.push(tags)}::text[]))`,
    );
  const window = photoPageWindow(query);
  const limit = params.push(window.limit);
  const offset = params.push(window.offset);
  const order =
    query.sort === 'name'
      ? 'caption asc, id'
      : `created_at ${query.sort === 'oldest' ? 'asc' : 'desc'}, id`;
  return tx.rows<{
    id: string;
    portfolioId: string;
    caption: string;
    url: string;
    ownerName: string | null;
    width?: number | null;
    height?: number | null;
    tags: Tag[];
  }>(
    `select page.id, page.portfolio_id, page.width, page.height, page.caption,
       page.url, page.owner_name, coalesce(image_tags.tags, '[]'::jsonb) as tags
     from (
       select pi.id, pi.portfolio_id, pi.width, pi.height, pi.caption, pi.created_at,
         pi.storage_path as url, coalesce(ph.display_name, st.name) as owner_name
       from portfolio_images pi join portfolios pf on pf.id=pi.portfolio_id
       left join photographers ph on ph.id=pf.photographer_id
       left join studios st on st.id=pf.studio_id
       where ${conditions.join(' and ')}
       order by ${order}
       limit $${limit} offset $${offset}
     ) page
     left join lateral (
       select jsonb_agg(jsonb_build_object(
         'id', t.id, 'name', t.name, 'slug', t.slug, 'kind', t.kind,
         'nameVi', to_jsonb(t)->>'name_vi', 'category', to_jsonb(t)->>'category'
       ) order by t.kind, t.name) as tags
       from image_tags it join tags t on t.id=it.tag_id
       where it.portfolio_image_id=page.id
     ) image_tags on true
     order by ${order}`,
    params,
  );
}

export async function listTagsForPortfolios(tx: Transaction, portfolioIds: string[]) {
  if (!portfolioIds.length) return [];
  return tx.rows<Tag & { portfolioId: string }>(
    `select distinct pi.portfolio_id, t.id, t.name, t.slug, t.kind,
       to_jsonb(t)->>'name_vi' as name_vi, to_jsonb(t)->>'category' as category
     from portfolio_images pi join image_tags it on it.portfolio_image_id=pi.id
     join tags t on t.id=it.tag_id
     where pi.portfolio_id=any($1::uuid[]) and not pi.is_hidden
       and coalesce((to_jsonb(t)->>'is_active')::boolean,true)
     order by t.kind,t.name`,
    [portfolioIds],
  );
}

/** Finds a non-deleted portfolio by id regardless of status. */
export async function findPortfolioById(
  tx: Transaction,
  portfolioId: string,
): Promise<OwnedPortfolio | undefined> {
  return tx.optional<OwnedPortfolio>(
    `select pf.id, pf.title, pf.description, pf.genre, pf.status,
            pf.owner_type, pf.photographer_id, pf.studio_id,
            pf.published_at, pf.created_at, pf.updated_at, coalesce(ph.display_name, st.name) as owner_name
     from portfolios pf
     left join photographers ph on ph.id = pf.photographer_id
     left join studios st on st.id = pf.studio_id
     where pf.id = $1 and pf.deleted_at is null`,
    [portfolioId],
  );
}

/** Checks whether a portfolio's owning provider is publicly visible (not hidden or deleted). */
export async function isPortfolioProviderVisible(
  tx: Transaction,
  portfolio: Pick<OwnedPortfolio, 'photographerId' | 'studioId'>,
): Promise<boolean> {
  if (portfolio.photographerId) {
    const row = await tx.optional<{ id: string }>(
      'select id from photographers where id = $1 and is_hidden = false',
      [portfolio.photographerId],
    );
    return row !== undefined;
  }
  if (portfolio.studioId) {
    const row = await tx.optional<{ id: string }>(
      'select id from studios where id = $1 and is_hidden = false and deleted_at is null',
      [portfolio.studioId],
    );
    return row !== undefined;
  }
  return false;
}

/** Lists visible images in a portfolio ordered by sort_order. */
export async function listPortfolioImages(
  tx: Transaction,
  portfolioId: string,
  photoId?: string,
): Promise<PortfolioImageRow[]> {
  const rows = await tx.rows<PortfolioImageRow>(
    `select id, portfolio_id, storage_path, width, height, caption, sort_order,
            provenance, source, license_note, crew_credits, is_hidden, created_at
     from portfolio_images
     where portfolio_id = $1 and is_hidden = false
     order by (id=$2::uuid) desc,sort_order asc,created_at asc,id
     limit case when $2::uuid is null then null else 7 end`,
    [portfolioId, photoId ?? null],
  );
  return rows.map((row) => ({
    ...row,
    width: Number(row.width),
    height: Number(row.height),
    sortOrder: Number(row.sortOrder),
  }));
}

/** Fetches tags for a batch of portfolio image IDs in a single query to avoid N+1. */
export async function listTagsForImages(tx: Transaction, imageIds: string[]) {
  const grouped = new Map<string, Tag[]>();
  if (imageIds.length === 0) return grouped;

  const rows = await tx.rows<Tag & { portfolioImageId: string }>(
    `select pit.portfolio_image_id, pit.source as assignment_source, t.id, t.name, t.slug, t.kind,
       to_jsonb(t)->>'name_vi' as name_vi, to_jsonb(t)->>'category' as category
     from image_tags pit
     join tags t on t.id = pit.tag_id
     where pit.portfolio_image_id = any($1::uuid[])
     order by t.kind, t.name`,
    [imageIds],
  );

  for (const row of rows) {
    const { portfolioImageId, ...tag } = row;
    const list = grouped.get(portfolioImageId) ?? [];
    list.push(tag);
    grouped.set(portfolioImageId, list);
  }
  return grouped;
}

/** Lists tags attached to a single portfolio image ordered by kind and name. */
export async function listTagsForImage(tx: Transaction, imageId: string): Promise<Tag[]> {
  const map = await listTagsForImages(tx, [imageId]);
  return map.get(imageId) ?? [];
}

/** Inserts a new personal photographer portfolio, setting published_at when published immediately. */
export async function insertPersonalPortfolio(
  tx: Transaction,
  photographerId: string,
  input: PortfolioInput,
): Promise<OwnedPortfolio> {
  return tx.one<OwnedPortfolio>(
    `insert into portfolios (
       owner_type, photographer_id, studio_id, title, description, genre, status, published_at
     )
     values (
       'photographer', $1, null, $2, $3, $4::genre, $5::portfolio_status,
       case when $5::portfolio_status = 'published' then now() else null end
     )
     returning id, title, description, genre, status,
               owner_type, photographer_id, studio_id,
               published_at, created_at, updated_at`,
    [photographerId, input.title, input.description, input.genre, input.status],
  );
}

/** Inserts a new studio-owned portfolio, setting published_at when published immediately. */
export async function insertStudioPortfolio(
  tx: Transaction,
  studioId: string,
  input: PortfolioInput,
): Promise<OwnedPortfolio> {
  return tx.one<OwnedPortfolio>(
    `insert into portfolios (
       owner_type, photographer_id, studio_id, title, description, genre, status, published_at
     )
     values (
       'studio', null, $1, $2, $3, $4::genre, $5::portfolio_status,
       case when $5::portfolio_status = 'published' then now() else null end
     )
     returning id, title, description, genre, status,
               owner_type, photographer_id, studio_id,
               published_at, created_at, updated_at`,
    [studioId, input.title, input.description, input.genre, input.status],
  );
}

/** Finds the ownership and status info of a non-deleted portfolio. */
export async function findPortfolioOwnership(
  tx: Transaction,
  portfolioId: string,
): Promise<PortfolioOwnershipRow | undefined> {
  return tx.optional<PortfolioOwnershipRow>(
    `select id, photographer_id, studio_id, status, published_at
     from portfolios
     where id = $1 and deleted_at is null`,
    [portfolioId],
  );
}

/** Updates an existing non-deleted portfolio, setting published_at on first publish. */
export async function updatePortfolio(
  tx: Transaction,
  portfolioId: string,
  input: PortfolioInput,
): Promise<OwnedPortfolio> {
  return tx.one<OwnedPortfolio>(
    `update portfolios
     set title = $2,
         description = $3,
         genre = $4::genre,
         status = $5::portfolio_status,
         published_at = case
           when $5::portfolio_status = 'published' and published_at is null then now()
           else published_at
         end,
         updated_at = now()
     where id = $1 and deleted_at is null
     returning id, title, description, genre, status,
               owner_type, photographer_id, studio_id,
               published_at, created_at, updated_at`,
    [portfolioId, input.title, input.description, input.genre, input.status],
  );
}

/** Soft-deletes a portfolio. */
export async function softDeletePortfolio(tx: Transaction, portfolioId: string): Promise<void> {
  await tx.execute('update portfolios set deleted_at = now(), updated_at = now() where id = $1', [
    portfolioId,
  ]);
}

export async function lockPendingPortfolioUpload(tx: Transaction, path: string) {
  await tx.execute(
    'select storage_path from private.pending_portfolio_uploads where storage_path=$1 for update',
    [path],
  );
}

export function similarColors(left: string | null, right: string | null) {
  if (!left || !right || left.length !== 432 || right.length !== 432) return false;
  const a = Buffer.from(left, 'hex');
  const b = Buffer.from(right, 'hex');
  const detailed = (pixels: Buffer) =>
    [0, 1, 2].some((channel) => {
      const samples = pixels.filter((_, index) => index % 3 === channel);
      return Math.max(...samples) - Math.min(...samples) >= 48;
    });
  return (
    a.length === 216 &&
    b.length === 216 &&
    detailed(a) &&
    detailed(b) &&
    a.reduce((sum, value, index) => sum + Math.abs(value - b[index]), 0) <= a.length * 3
  );
}

/** Serialize registration and publication. Unpublished albums must not reserve someone else's photos. */
export async function matchesAnotherPortfolioOwner(
  tx: Transaction,
  portfolioId: string,
  image?: PortfolioFingerprint & { width: number; height: number; storagePath: string },
) {
  await tx.execute("select pg_advisory_xact_lock(hashtext('portfolio-image-registration'))");
  const candidates = await tx.rows<{
    exact: boolean;
    visualColors: string | null;
    sourceColors: string | null;
  }>(
    `with incoming as (
      select $2::text as digest,$3::bit(64) as edges,$4::float as ratio,$5::text as colors,$6::text as path
      where $6 is not null
      union all
      select stored_sha256,visual_edges,width::float/nullif(height,0),visual_colors,storage_path
      from portfolio_images where $6 is null and portfolio_id=$1 and not is_hidden
    )
    select (src.digest=i.stored_sha256 or src.digest=i.content_sha256) as exact,
           i.visual_colors,src.colors as source_colors
    from incoming src cross join public.portfolio_images i
    join public.portfolios p on p.id=i.portfolio_id
    join public.portfolios target on target.id=$1
    where p.status='published' and not i.is_hidden and p.deleted_at is null
      and (p.photographer_id,p.studio_id) is distinct from (target.photographer_id,target.studio_id)
      and not (split_part(src.path,'/',2)=target.id::text and split_part(i.storage_path,'/',2)=p.id::text
        and split_part(src.path,'/',1)=split_part(i.storage_path,'/',1))
      and (src.digest=i.stored_sha256 or src.digest=i.content_sha256 or
        (bit_count(i.visual_edges # src.edges)<=3 and abs(ln((i.width::float/nullif(i.height,0))/src.ratio))<0.015))`,
    [
      portfolioId,
      image?.contentSha256 ?? null,
      image?.visualEdges ?? null,
      image ? image.width / image.height : null,
      image?.visualColors ?? null,
      image?.storagePath ?? null,
    ],
  );
  if (candidates.some((row) => row.exact)) return true;
  if (candidates.some((row) => similarColors(row.sourceColors, row.visualColors)))
    return 'similar' as const;
  return false;
}

/** Inserts an image row with dimensions and provenance metadata into a portfolio. */
export async function insertPortfolioImage(
  tx: Transaction,
  portfolioId: string,
  input: PortfolioImageInput & PortfolioFingerprint & { width: number; height: number },
): Promise<PortfolioImageRow> {
  const row = await tx.one<PortfolioImageRow>(
    `insert into portfolio_images (
       portfolio_id, storage_path, width, height, caption, sort_order,
       provenance, source, license_note, crew_credits, stored_sha256, visual_edges, visual_colors
     )
     values ($1, $2, $3, $4, $5, $6, $7::provenance, $8, $9, $10, $11, $12::bit(64), $13)
     on conflict (storage_path) do update set storage_path=excluded.storage_path
     returning id, portfolio_id, storage_path, width, height, caption, sort_order,
               provenance, source, license_note, crew_credits, is_hidden, created_at`,
    [
      portfolioId,
      input.storagePath,
      input.width,
      input.height,
      input.caption,
      input.sortOrder,
      input.provenance,
      input.source ?? null,
      input.licenseNote ?? null,
      input.crewCredits ?? '',
      input.contentSha256,
      input.visualEdges,
      input.visualColors,
    ],
  );
  await tx.execute('delete from private.pending_portfolio_uploads where storage_path=$1', [
    input.storagePath,
  ]);
  return {
    ...row,
    width: Number(row.width),
    height: Number(row.height),
    sortOrder: Number(row.sortOrder),
  };
}

/** Finds the owning portfolio of a non-deleted portfolio image. */
export async function findPortfolioImageOwnership(
  tx: Transaction,
  imageId: string,
): Promise<(PortfolioOwnershipRow & { imageId: string }) | undefined> {
  return tx.optional<PortfolioOwnershipRow & { imageId: string }>(
    `select pi.id as image_id, pf.id, pf.photographer_id, pf.studio_id, pf.status, pf.published_at
     from portfolio_images pi
     join portfolios pf on pf.id = pi.portfolio_id
     where pi.id = $1 and not pi.is_hidden and pf.deleted_at is null`,
    [imageId],
  );
}

export async function setPortfolioCover(tx: Transaction, portfolioId: string, imageId: string) {
  await tx.execute('select id from portfolios where id=$1 for update', [portfolioId]);
  await tx.execute(
    `with ordered as (
       select id, row_number() over (order by (id=$2::uuid) desc, sort_order, created_at, id) - 1 as position
       from portfolio_images where portfolio_id=$1 and not is_hidden
     ) update portfolio_images pi set sort_order=ordered.position from ordered where pi.id=ordered.id`,
    [portfolioId, imageId],
  );
}

export async function movePortfolioImage(
  tx: Transaction,
  portfolioId: string,
  imageId: string,
  direction: 'earlier' | 'later',
) {
  await tx.execute('select id from portfolios where id=$1 for update', [portfolioId]);
  const images = await tx.rows<{ id: string }>(
    `select id from portfolio_images where portfolio_id=$1 and not is_hidden
     order by sort_order, created_at, id`,
    [portfolioId],
  );
  const index = images.findIndex((image) => image.id === imageId);
  const other = index + (direction === 'earlier' ? -1 : 1);
  if (index < 0 || other < 0 || other >= images.length) return;
  [images[index], images[other]] = [images[other], images[index]];
  await tx.execute(
    `update portfolio_images pi set sort_order=(ordered.position - 1)::integer
     from unnest($2::uuid[]) with ordinality as ordered(id,position)
     where pi.portfolio_id=$1 and pi.id=ordered.id and not pi.is_hidden`,
    [portfolioId, images.map((image) => image.id)],
  );
}

export async function editPortfolioImageDetails(
  tx: Transaction,
  imageId: string,
  input: Partial<Pick<PortfolioImageInput, 'caption' | 'provenance'>>,
) {
  await tx.execute(
    `update portfolio_images set caption=coalesce($2,caption),
      provenance=coalesce($3::provenance,provenance), updated_at=now()
     where id=$1 and not is_hidden`,
    [imageId, input.caption ?? null, input.provenance ?? null],
  );
}

/** Counts how many of the given tag IDs exist in the tags table. */
export async function countExistingTags(tx: Transaction, tagIds: string[]): Promise<number> {
  if (tagIds.length === 0) return 0;
  const row = await tx.one<{ count: string }>(
    'select count(*)::text as count from tags where id = any($1::uuid[])',
    [tagIds],
  );
  return Number(row.count);
}

/** Replaces all tag assignments on a portfolio image in bulk. */
export async function replacePortfolioImageTags(
  tx: Transaction,
  imageId: string,
  tagIds: string[],
): Promise<void> {
  await tx.execute("delete from image_tags where portfolio_image_id = $1 and source = 'manual'", [
    imageId,
  ]);
  if (tagIds.length === 0) return;

  await tx.execute(
    `insert into image_tags (portfolio_image_id, tag_id, source)
     select $1, unnest($2::uuid[]), 'manual'
     on conflict (portfolio_image_id, tag_id) do nothing`,
    [imageId, tagIds],
  );
}

// ---------- 102e: Invitations, Members, Resources & Add-ons ----------

/** Acquires a transaction-scoped advisory lock per studio to serialize membership mutations. */
export async function lockStudioMembers(tx: Transaction, studioId: string): Promise<void> {
  await tx.execute("select pg_advisory_xact_lock(hashtext('studio_members:' || $1))", [studioId]);
  await tx.one('select id from studios where id=$1 and deleted_at is null for update', [studioId]);
}

/** Lists pending invitations addressed to the caller's account. */
export async function listPendingInvitationsForUser(
  tx: Transaction,
  userId: string,
): Promise<MyInvitation[]> {
  return tx.rows<MyInvitation>(
    `select si.id, si.studio_id, si.recipient_user_id, si.photographer_id, si.role, si.status, si.invited_by,
            si.responded_at, si.created_at, si.updated_at,
            st.name as studio_name,
            coalesce(pr.display_name, '') as inviter_name
     from studio_invitations si
     join studios st on st.id = si.studio_id
     left join profiles pr on pr.id = si.invited_by
     where si.recipient_user_id = $1
       and si.status = 'pending'
       and st.deleted_at is null
     order by si.created_at desc`,
    [userId],
  );
}

export function listStudioInvitations(tx: Transaction, studioId: string) {
  return tx.rows<
    Pick<StudioInvitation, 'id' | 'role' | 'status' | 'createdAt'> & {
      displayName: string;
      userName: string;
      avatarPath: string | null;
    }
  >(
    `select i.id, i.role, i.status, i.created_at, pr.display_name, pr.user_name, pr.avatar_path
     from studio_invitations i join profiles pr on pr.id=i.recipient_user_id
     where i.studio_id=$1
     order by (i.status='pending') desc, i.created_at desc, i.id desc`,
    [studioId],
  );
}

export function findStudioInvitee(tx: Transaction, userId: string) {
  return tx.optional<{ userId: string; photographerId: string | null }>(
    `select pr.id as user_id, p.id as photographer_id
     from profiles pr join auth.users u on u.id=pr.id and u.email_confirmed_at is not null
     left join photographers p on p.user_id=pr.id and not p.is_hidden
     where pr.id=$1`,
    [userId],
  );
}

/** Finds the user_id for a photographer id, or undefined if the photographer does not exist. */
export async function findPhotographerUserId(
  tx: Transaction,
  photographerId: string,
): Promise<string | undefined> {
  const row = await tx.optional<{ userId: string }>(
    'select user_id from photographers where id = $1 and not is_hidden',
    [photographerId],
  );
  return row?.userId;
}

/** Checks whether a user is already a member of a studio. */
export async function isStudioMember(
  tx: Transaction,
  studioId: string,
  userId: string,
): Promise<boolean> {
  const row = await tx.optional<{ userId: string }>(
    'select user_id from studio_members where studio_id = $1 and user_id = $2',
    [studioId, userId],
  );
  return row !== undefined;
}

/** Checks whether a pending invitation already exists for the studio and account. */
export async function hasPendingStudioInvitation(
  tx: Transaction,
  studioId: string,
  recipientUserId: string,
): Promise<boolean> {
  const row = await tx.optional<{ id: string }>(
    `select id from studio_invitations
     where studio_id = $1 and recipient_user_id = $2 and status = 'pending'`,
    [studioId, recipientUserId],
  );
  return row !== undefined;
}

/** Creates a pending studio invitation. */
export async function insertStudioInvitation(
  tx: Transaction,
  studioId: string,
  invitedBy: string,
  input: Pick<StudioInvitation, 'recipientUserId' | 'photographerId' | 'role'>,
): Promise<StudioInvitation> {
  return tx.one<StudioInvitation>(
    `insert into studio_invitations (studio_id, recipient_user_id, photographer_id, role, status, invited_by)
     values ($1, $2, $3, $4::studio_member_role, 'pending', $5)
     returning id, studio_id, recipient_user_id, photographer_id, role, status, invited_by,
               responded_at, created_at, updated_at`,
    [studioId, input.recipientUserId, input.photographerId, input.role, invitedBy],
  );
}

/** Finds an invitation for an active studio. */
export async function findInvitationWithRecipient(
  tx: Transaction,
  invitationId: string,
): Promise<StudioInvitation | undefined> {
  return tx.optional<StudioInvitation>(
    `select si.id, si.studio_id, si.recipient_user_id, si.photographer_id, si.role, si.status,
            si.invited_by, si.responded_at, si.created_at, si.updated_at
     from studio_invitations si
     join studios s on s.id=si.studio_id and s.deleted_at is null
     where si.id = $1`,
    [invitationId],
  );
}

/** Atomically transitions a pending invitation; returns undefined if already responded/revoked. */
export async function respondPendingInvitation(
  tx: Transaction,
  invitationId: string,
  status: 'accepted' | 'declined' | 'revoked',
): Promise<StudioInvitation | undefined> {
  return tx.optional<StudioInvitation>(
    `update studio_invitations
     set status = $2::invitation_status, responded_at = now(), updated_at = now()
     where id = $1 and status = 'pending'
     returning id, studio_id, recipient_user_id, photographer_id, role, status, invited_by,
               responded_at, created_at, updated_at`,
    [invitationId, status],
  );
}

/** Legacy memberships of dedicated administrators cannot keep a studio operational. */
export async function hasOtherStudioManager(
  tx: Transaction,
  studioId: string,
  userId: string,
): Promise<boolean> {
  const row = await tx.one<{ managed: boolean }>(
    `select exists (select 1 from studio_members m
     where m.studio_id = $1 and m.role = 'manager' and m.user_id<>$2
       and not exists (select 1 from user_roles ur where ur.user_id=m.user_id)) as managed`,
    [studioId, userId],
  );
  return row.managed;
}

/** Finds a member's current role in a studio, or undefined if not a member. */
export async function findStudioMemberRole(
  tx: Transaction,
  studioId: string,
  userId: string,
): Promise<'manager' | 'photographer' | undefined> {
  const row = await tx.optional<{ role: 'manager' | 'photographer' }>(
    'select role from studio_members where studio_id = $1 and user_id = $2',
    [studioId, userId],
  );
  return row?.role;
}

/** Updates a studio member's role and returns their updated team member record. */
export async function updateStudioMemberRole(
  tx: Transaction,
  studioId: string,
  userId: string,
  role: 'manager' | 'photographer',
): Promise<StudioTeamMember> {
  await tx.execute(
    'update studio_members set role = $3::studio_member_role where studio_id = $1 and user_id = $2',
    [studioId, userId, role],
  );
  return tx.one<StudioTeamMember>(
    `select m.studio_id, m.user_id, m.role, m.joined_at,
            coalesce(pr.display_name, '') as display_name,
            coalesce(pr.user_name, '') as user_name,
            p.id as photographer_id, pr.avatar_path
     from studio_members m
     left join profiles pr on pr.id = m.user_id
     left join photographers p on p.user_id = m.user_id
     where m.studio_id = $1 and m.user_id = $2`,
    [studioId, userId],
  );
}

/** Checks whether a user has active studio bookings assigned to their photographer profile. */
export async function hasActiveStudioBookingAssignments(
  tx: Transaction,
  studioId: string,
  userId: string,
): Promise<boolean> {
  const row = await tx.optional<{ id: string }>(
    `select b.id
     from bookings b
     join photographers p on p.user_id = $2
     where b.studio_id = $1
       and (p.id=b.assigned_photographer_id or exists (
         select 1 from booking_team t where t.booking_id=b.id and t.photographer_id=p.id))
       and b.status not in ('completed', 'cancelled', 'rejected')
     limit 1`,
    [studioId, userId],
  );
  return row !== undefined;
}

/** Removes a member from a studio. */
export async function deleteStudioMember(
  tx: Transaction,
  studioId: string,
  userId: string,
): Promise<void> {
  await tx.execute('delete from studio_members where studio_id = $1 and user_id = $2', [
    studioId,
    userId,
  ]);
}

/** Lists non-deleted resources belonging to a studio. */
export async function listStudioResources(
  tx: Transaction,
  studioId: string,
): Promise<StudioResource[]> {
  return tx.rows<StudioResource>(
    `select id, studio_id, name, type, description, is_active, created_at, updated_at
     from studio_resources
     where studio_id = $1 and deleted_at is null
     order by name`,
    [studioId],
  );
}

/** Inserts a new studio resource. */
export async function insertStudioResource(
  tx: Transaction,
  studioId: string,
  input: StudioResourceInput,
): Promise<StudioResource> {
  return tx.one<StudioResource>(
    `insert into studio_resources (studio_id, name, type, description, is_active)
     values ($1, $2, $3::resource_type, $4, $5)
     returning id, studio_id, name, type, description, is_active, created_at, updated_at`,
    [studioId, input.name, input.type, input.description, input.isActive],
  );
}

/** Finds the owning studio_id of a non-deleted resource. */
export async function findResourceStudioId(
  tx: Transaction,
  resourceId: string,
): Promise<string | undefined> {
  const row = await tx.optional<{ studioId: string }>(
    'select studio_id from studio_resources where id = $1 and deleted_at is null',
    [resourceId],
  );
  return row?.studioId;
}

/** Updates an existing non-deleted studio resource. */
export async function updateStudioResource(
  tx: Transaction,
  resourceId: string,
  input: StudioResourceInput,
): Promise<StudioResource> {
  return tx.one<StudioResource>(
    `update studio_resources
     set name = $2, type = $3::resource_type, description = $4, is_active = $5, updated_at = now()
     where id = $1 and deleted_at is null
     returning id, studio_id, name, type, description, is_active, created_at, updated_at`,
    [resourceId, input.name, input.type, input.description, input.isActive],
  );
}

/** Soft-deletes a studio resource and marks it inactive. */
export async function softDeleteStudioResource(tx: Transaction, resourceId: string): Promise<void> {
  await tx.execute(
    'update studio_resources set deleted_at = now(), is_active = false, updated_at = now() where id = $1',
    [resourceId],
  );
}

/** Lists active add-ons for an active service belonging to a visible provider, or undefined if hidden/missing. */
export async function listActivePublicServiceAddOns(
  tx: Transaction,
  serviceId: string,
): Promise<ServiceAddOn[] | undefined> {
  if (!(await findActivePublicService(tx, serviceId))) return undefined;
  return listActiveServiceAddOns(tx, serviceId);
}

export async function listActiveServiceAddOns(tx: Transaction, serviceId: string) {
  const rows = await tx.rows<ServiceAddOn>(
    `select id, service_id, name, description, price, is_active, created_at, updated_at
     from service_add_ons
     where service_id = $1 and is_active = true and deleted_at is null
     order by name, id`,
    [serviceId],
  );
  return rows.map(coerceServiceAddOn);
}

/** Inserts a new add-on for a service. */
export async function listOwnedServiceAddOns(tx: Transaction, serviceId: string) {
  const rows = await tx.rows<ServiceAddOn>(
    `select id, service_id, name, description, price, is_active, created_at, updated_at
     from service_add_ons where service_id = $1 and deleted_at is null order by name, id`,
    [serviceId],
  );
  return rows.map(coerceServiceAddOn);
}

export async function updateServiceAddOn(
  tx: Transaction,
  serviceId: string,
  addOnId: string,
  input: ServiceAddOnInput,
) {
  const row = await tx.optional<ServiceAddOn>(
    `update service_add_ons set name = $3, description = $4, price = $5,
       is_active = $6, updated_at = now()
     where service_id = $1 and id = $2 and deleted_at is null
     returning id, service_id, name, description, price, is_active, created_at, updated_at`,
    [serviceId, addOnId, input.name, input.description, input.price, input.isActive],
  );
  return row ? coerceServiceAddOn(row) : undefined;
}

export async function insertServiceAddOn(
  tx: Transaction,
  serviceId: string,
  input: ServiceAddOnInput,
): Promise<ServiceAddOn> {
  const row = await tx.one<ServiceAddOn>(
    `insert into service_add_ons (service_id, name, description, price, is_active)
     values ($1, $2, $3, $4, $5)
     returning id, service_id, name, description, price, is_active, created_at, updated_at`,
    [serviceId, input.name, input.description, input.price, input.isActive],
  );
  return coerceServiceAddOn(row);
}
