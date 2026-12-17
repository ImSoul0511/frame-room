import type { Profile, photographerInputSchema, profileInputSchema } from '@frameroom/shared';
import type { z } from 'zod';

import type { OwnPhotographer } from '../schemas/own-photographer.js';
import type { Transaction } from './database.js';

type ProfileInput = z.output<typeof profileInputSchema>;
type PhotographerInput = z.output<typeof photographerInputSchema>;

// Roles are derived from rows, never stored from signup metadata or request bodies:
// photographer from its row, studio_manager from current membership, admin from user_roles.
const PROFILE_SQL = `
  select p.id, p.user_name, p.display_name, p.avatar_path, p.created_at,
    case when a.role is not null then array[a.role] else array_remove(array[
      'client',
      case when exists (select 1 from photographers where user_id = p.id) then 'photographer' end,
      case when exists (
        select 1 from studio_members m join studios s on s.id = m.studio_id
        where m.user_id = p.id and m.role = 'manager' and s.deleted_at is null
      ) then 'studio_manager' end
    ], null) end as roles
  from profiles p
  left join user_roles a on a.user_id=p.id
  where p.id = $1`;

const PHOTOGRAPHER_COLUMNS =
  "id, user_id, display_name, bio, city, district, genres::text[] as genres, styles, contact_email, professional_roles, to_jsonb(photographers)->>'cover_path' as cover_path, is_hidden, created_at, updated_at";

export function updatePhotographerCover(tx: Transaction, userId: string, path: string) {
  return tx.optional<OwnPhotographer>(
    `update photographers set cover_path = $2 where user_id = $1 returning ${PHOTOGRAPHER_COLUMNS}`,
    [userId, path],
  );
}

export function findProfile(tx: Transaction, userId: string) {
  return tx.optional<Profile>(PROFILE_SQL, [userId]);
}

export function usernameAvailability(tx: Transaction, userId: string, userName: string) {
  return tx.one<{ available: boolean }>(
    'select not exists (select 1 from profiles where user_name=$1 and id<>$2) as available',
    [userName, userId],
  );
}

export async function findProfileByVerifiedEmail(tx: Transaction, email: string) {
  const matches = await tx.rows<{ userId: string; userName: string; displayName: string }>(
    `select p.id as user_id, p.user_name, p.display_name
     from auth.users u join profiles p on p.id = u.id
     where lower(u.email) = $1 and u.email_confirmed_at is not null
     limit 2`,
    [email],
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export async function updateAvatar(tx: Transaction, userId: string, avatarPath: string | null) {
  return Boolean(
    await tx.optional<{ id: string }>(
      'update profiles set avatar_path = $2 where id = $1 returning id',
      [userId, avatarPath],
    ),
  );
}

/** Serializes concurrent creation by the same user until the transaction ends. */
export async function lockUser(tx: Transaction, userId: string) {
  await tx.execute('select pg_advisory_xact_lock(hashtextextended($1, 0))', [userId]);
}

export function insertProfile(tx: Transaction, userId: string, input: ProfileInput) {
  return tx.execute('insert into profiles (id, user_name, display_name) values ($1, $2, $3)', [
    userId,
    input.userName,
    input.displayName,
  ]);
}

/** Returns false when the caller has no profile row. */
export async function updateProfile(tx: Transaction, userId: string, input: ProfileInput) {
  const row = await tx.optional<{ id: string }>(
    'update profiles set user_name = $2, display_name = $3 where id = $1 returning id',
    [userId, input.userName, input.displayName],
  );
  return row !== undefined;
}

export function findPhotographer(tx: Transaction, userId: string) {
  return tx.optional<OwnPhotographer>(
    `select ${PHOTOGRAPHER_COLUMNS} from photographers where user_id = $1`,
    [userId],
  );
}

export function insertPhotographer(tx: Transaction, userId: string, input: PhotographerInput) {
  return tx.one<OwnPhotographer>(
    `insert into photographers (user_id, display_name, bio, city, district, genres, styles, contact_email, professional_roles)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning ${PHOTOGRAPHER_COLUMNS}`,
    [
      userId,
      input.displayName,
      input.bio,
      input.city,
      input.district,
      input.genres,
      input.styles,
      input.contactEmail ?? null,
      input.professionalRoles ?? [],
    ],
  );
}

export function updatePhotographer(tx: Transaction, userId: string, input: PhotographerInput) {
  return tx.optional<OwnPhotographer>(
    `update photographers
     set display_name = $2, bio = $3, city = $4, district = $5, genres = $6, styles = $7,
       contact_email = case when $8 then $9 else contact_email end,
       professional_roles = coalesce($10, professional_roles)
     where user_id = $1 returning ${PHOTOGRAPHER_COLUMNS}`,
    [
      userId,
      input.displayName,
      input.bio,
      input.city,
      input.district,
      input.genres,
      input.styles,
      input.contactEmail !== undefined,
      input.contactEmail ?? null,
      input.professionalRoles ?? null,
    ],
  );
}
