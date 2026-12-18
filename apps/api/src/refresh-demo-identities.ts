import { loadEnv } from './config/env.js';
import { demoPhotographers } from './demo-photographers.js';
import { PgDatabase } from './repositories/database.js';
import { refreshDemoIdentity } from './repositories/demo-identity.js';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--apply'))
  throw new Error(
    'Run without arguments to preview or pass --apply to update the matched demo identities.',
  );
const apply = args[0] === '--apply';
const { DATABASE_URL } = loadEnv();
if (!DATABASE_URL) throw new Error('DATABASE_URL is required.');
const db = new PgDatabase(DATABASE_URL);
try {
  const records = await db.run(null, async (tx) => {
    const rows = [];
    for (const demo of demoPhotographers) {
      const match = await refreshDemoIdentity(tx, demo, apply);
      rows.push({
        username: demo.username,
        email: demo.email,
        userId: match?.userId ?? null,
        photographerId: match?.photographerId ?? null,
        displayName: demo.name,
        status: match ? (apply ? 'updated' : 'matched') : 'skipped',
      });
    }
    return rows;
  });
  process.stdout.write(JSON.stringify(records, null, 2) + '\n');
} finally {
  await db.close();
}
