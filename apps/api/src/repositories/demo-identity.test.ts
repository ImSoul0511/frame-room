import { expect, it, vi } from 'vitest';
import { demoPhotographers, legacyDemoBio } from '../demo-photographers.js';
import type { Transaction } from './database.js';
import { refreshDemoIdentity } from './demo-identity.js';

const demo = demoPhotographers[0];
const candidate = { userId: 'verified-demo-user', photographerId: 'verified-demo-photographer' };
const transaction = (match: typeof candidate | undefined) =>
  ({
    optional: vi.fn().mockResolvedValue(match),
    rows: vi.fn(),
    one: vi.fn(),
    execute: vi.fn(),
  }) satisfies Transaction;

it('previews a candidate using explicit identifiers and all legacy metadata without writing', async () => {
  const tx = transaction(candidate);
  expect(await refreshDemoIdentity(tx, demo)).toEqual(candidate);
  expect(tx.optional).toHaveBeenCalledWith(
    expect.stringContaining('u.email=$1 and p.user_name=$2 and ph.genres=array[$3::public.genre]'),
    [demo.email, demo.username, demo.genre, demo.legacyName, legacyDemoBio],
  );
  expect(tx.optional.mock.calls[0][0]).toContain(
    'p.display_name=$4 and ph.display_name=$4 and ph.bio=$5',
  );
  expect(tx.execute).not.toHaveBeenCalled();
});

it('updates only the matched display names and biography and skips a nonmatching record', async () => {
  const tx = transaction(candidate);
  await refreshDemoIdentity(tx, demo, true);
  expect(tx.optional.mock.calls[0][0]).toContain('for update of u,p,ph');
  expect(tx.execute.mock.calls).toEqual([
    ['update public.profiles set display_name=$2 where id=$1', [candidate.userId, demo.name]],
    [
      'update public.photographers set display_name=$2,bio=$3 where id=$1',
      [candidate.photographerId, demo.name, demo.bio],
    ],
  ]);
  const unmatched = transaction(undefined);
  await refreshDemoIdentity(unmatched, demo, true);
  expect(unmatched.execute).not.toHaveBeenCalled();
});
