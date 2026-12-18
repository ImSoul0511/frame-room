import { legacyDemoBio, type DemoPhotographer } from '../demo-photographers.js';
import type { Transaction } from './database.js';

export async function refreshDemoIdentity(tx: Transaction, demo: DemoPhotographer, apply = false) {
  // Only the original seeded identity is eligible. Leave customized or unrelated profiles alone.
  const candidate = await tx.optional<{ userId: string; photographerId: string }>(
    `select p.id as user_id, ph.id as photographer_id
     from auth.users u
     join public.profiles p on p.id=u.id
     join public.photographers ph on ph.user_id=p.id
     where u.email=$1 and p.user_name=$2 and ph.genres=array[$3::public.genre]
       and p.display_name=$4 and ph.display_name=$4 and ph.bio=$5
     ${apply ? 'for update of u,p,ph' : ''}`,
    [demo.email, demo.username, demo.genre, demo.legacyName, legacyDemoBio],
  );
  if (apply && candidate) {
    await tx.execute('update public.profiles set display_name=$2 where id=$1', [
      candidate.userId,
      demo.name,
    ]);
    await tx.execute('update public.photographers set display_name=$2,bio=$3 where id=$1', [
      candidate.photographerId,
      demo.name,
      demo.bio,
    ]);
  }
  return candidate;
}
