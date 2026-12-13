import sharp from 'sharp';
import { loadEnv } from './config/env.js';
import { portfolioFingerprint } from './lib/portfolio-upload.js';
import { PgDatabase } from './repositories/database.js';
import { MediaService } from './services/media.js';

// Dry run counts the outstanding rows. --apply indexes existing originals in place.
const env = loadEnv();
const db = new PgDatabase(env.DATABASE_URL);
const media = new MediaService(env);
try {
  const photos = await db.run(null, (tx) =>
    tx.rows<{ id: string; storagePath: string }>(
      `select i.id, i.storage_path from public.portfolio_images i
     join public.portfolios p on p.id=i.portfolio_id
     where p.deleted_at is null and not i.is_hidden and (i.visual_edges is null or i.stored_sha256 is null or i.visual_colors is null) order by i.id`,
    ),
  );
  process.stdout.write(`Portfolio photos awaiting fingerprint: ${photos.length}\n`);
  if (process.argv.includes('--apply')) {
    let indexed = 0;
    let failed = 0;
    for (let offset = 0; offset < photos.length; offset += 6) {
      const batch = photos.slice(offset, offset + 6);
      const results = await Promise.all(
        batch.map(async (photo) => {
          try {
            const bytes = await media.download(
              'portfolio-images',
              photo.storagePath,
              undefined,
              AbortSignal.timeout(30000),
            );
            const { width, height } = await sharp(bytes).metadata();
            if (!width || !height) throw new Error('Invalid image');
            const hash = await portfolioFingerprint(bytes, width, height);
            return {
              id: photo.id,
              path: photo.storagePath,
              hash: hash.contentSha256,
              edges: hash.visualEdges,
              colors: hash.visualColors,
            };
          } catch {
            failed++;
            process.stderr.write(`Could not index photo ${photo.id}\n`);
          }
        }),
      );
      const valid = results.filter((row) => row !== undefined);
      if (valid.length) {
        const updated = await db.run(null, (tx) =>
          tx.rows(
            `update public.portfolio_images i set stored_sha256=f.hash, visual_edges=f.edges::bit(64), visual_colors=f.colors
           from jsonb_to_recordset($1::jsonb) as f(id uuid,path text,hash text,edges text,colors text)
           where i.id=f.id and i.storage_path=f.path and not i.is_hidden
             and (i.visual_edges is null or i.stored_sha256 is null or i.visual_colors is null)
             and exists (select 1 from public.portfolios p where p.id=i.portfolio_id and p.deleted_at is null)
           returning i.id`,
            [JSON.stringify(valid)],
          ),
        );
        indexed += updated.length;
      }
      if ((offset + batch.length) % 60 === 0)
        process.stdout.write(`Indexed ${indexed}/${photos.length}\n`);
      if (failed >= 18 && indexed === 0)
        throw new Error('Storage unavailable, stopping the backfill');
    }
    process.stdout.write(`Processed ${indexed} photos, ${failed} failed.\n`);
    if (failed) process.exitCode = 1;
  }
} finally {
  await db.close();
}
