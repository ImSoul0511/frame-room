import { lookupEmailSchema, type AdminAccount, type AdminRoleChange } from '@frameroom/shared';
import { requireCondition } from '../lib/errors.js';
import type { Transaction } from '../repositories/database.js';
import { findProfileByVerifiedEmail } from '../repositories/profiles.js';
import { admin } from './access.js';

export async function listAdminAccounts(tx: Transaction) {
  await admin(tx);
  return tx.rows<AdminAccount>(
    `select p.id, p.display_name, p.user_name, r.role
     from user_roles r join profiles p on p.id=r.user_id
     order by (p.id=auth.uid()) desc, p.display_name, p.id`,
  );
}

export async function findAdminCandidates(tx: Transaction, term: string) {
  await admin(tx);
  const email = lookupEmailSchema.safeParse(term);
  if (term.includes('@') && !email.success) return [];
  const match = email.success ? await findProfileByVerifiedEmail(tx, email.data) : undefined;
  if (email.success && !match) return [];
  return tx.rows<AdminAccount>(
    `select p.id, p.display_name, p.user_name, null::text as role
     from profiles p join auth.users u on u.id=p.id
     where u.email_confirmed_at is not null and p.id<>auth.uid()
       and not exists (select 1 from user_roles r where r.user_id=p.id)
       and ${match ? 'p.id=$1' : '(strpos(lower(p.user_name),lower($1))>0 or strpos(lower(p.display_name),lower($1))>0)'}
     order by p.display_name,p.id limit 8`,
    [match?.userId ?? term],
  );
}

export async function changeAdminRole(
  tx: Transaction,
  actorId: string,
  targetId: string,
  { role, expectedRole }: AdminRoleChange,
) {
  await admin(tx);
  requireCondition(actorId.toLowerCase() !== targetId.toLowerCase());
  // Serialize changes and recheck the caller after waiting, including concurrent demotions.
  await tx.execute("select pg_advisory_xact_lock(hashtextextended('frameroom.admin-roles', 0))");
  await admin(tx);
  const target = await tx.optional<AdminAccount>(
    `select p.id, p.display_name, p.user_name, r.role
     from profiles p join auth.users u on u.id=p.id
     left join user_roles r on r.user_id=p.id
     where p.id=$1 and (u.email_confirmed_at is not null or $2::boolean)
     for update of p`,
    [targetId, role === null],
  );
  requireCondition(target, 404, 'not_found');
  requireCondition(target.role === expectedRole, 409, 'stale_version');
  if (role === null) {
    await tx.execute('delete from user_roles where user_id=$1', [targetId]);
  } else if (expectedRole === null) {
    await tx.execute('insert into user_roles(user_id,role) values($1,$2)', [targetId, role]);
  } else {
    await tx.execute('update user_roles set role=$2,granted_at=now() where user_id=$1', [
      targetId,
      role,
    ]);
  }
  return { ...target, role };
}
