import { z } from 'zod';
import { defaultUploadInputLimitMiB, idSchema, uploadInputLimit } from '@frameroom/shared';
import { authenticateVerified } from '../lib/auth.js';
import { ApiError, requireCondition } from '../lib/errors.js';
import type { ApiModule } from '../plugins/route.js';
import { MediaService, uploadBuckets } from '../services/media.js';
import { isRetouch } from '../services/collaboration.js';
import { booking } from '../services/access.js';
import { requireCloudBusinessAccount } from '../services/cloud-catalog.js';

const querySchema = z.object({
  bucket: z.enum(uploadBuckets),
  scopeId: idSchema.optional(),
  retouchRound: z.coerce.number().int().min(2).optional(),
});
const outputSchema = z.object({
  storagePath: z.string(),
  mimeType: z.string(),
  width: z.number().int(),
  height: z.number().int(),
});
export const uploadsModule: ApiModule = {
  name: 'uploads',
  register(app, deps) {
    const media = new MediaService(deps.env);
    deps.openApi.add({
      method: 'POST',
      url: '/v1/uploads',
      summary: `Upload one scoped image. Input limit: 50 MiB for portfolio, brief reference, room and conversation images, ${defaultUploadInputLimitMiB} MiB otherwise. Maximum 40 million pixels.`,
      isPublic: false,
      status: 201,
      successStatuses: [],
      query: querySchema,
      body: z.object({ file: z.string().describe('Binary image file') }),
      requestContentType: 'multipart/form-data',
      response: outputSchema,
      envelope: true,
      errors: [400, 401, 403, 404, 409, 413, 422, 503],
    });
    app.post('/v1/uploads', async (request, reply) => {
      const actor = await authenticateVerified(deps.authenticate, request.headers.authorization);
      const query = querySchema.parse(request.query);
      if (!deps.db.isConfigured) await requireCloudBusinessAccount(deps.env, actor.id);
      const prefix =
        (query.bucket === 'avatars' || query.bucket === 'profile-covers') &&
        !query.scopeId &&
        !deps.db.isConfigured
          ? actor.id
          : await deps.db.run(actor.id, (tx) =>
              media.authorizeUpload(tx, actor.id, query.bucket, query.scopeId),
            );
      if (query.retouchRound) {
        requireCondition(
          query.bucket === 'gallery-previews' && query.scopeId,
          400,
          'invalid_input',
        );
        requireCondition(
          prefix === `${query.scopeId}/round-${query.retouchRound}`,
          409,
          'stale_version',
        );
        const b = await deps.db.run(actor.id, (tx) => booking(tx, query.scopeId!));
        requireCondition(isRetouch(b), 422, 'invalid_selection');
      }
      const inputLimit = uploadInputLimit(query.bucket);
      // Give the parser one byte of headroom so it can accept a file at the exact cap.
      const parts = request.parts({ limits: { fileSize: inputLimit + 1 } });
      let file: Buffer | undefined;
      let mime = '';
      let name = '';
      try {
        for await (const part of parts) {
          requireCondition(part.type === 'file' && !file, 400, 'one_file_required');
          if (part.type === 'file') {
            file = await part.toBuffer();
            mime = part.mimetype;
            name = part.filename;
          }
        }
      } catch (error) {
        if (error instanceof ApiError) throw error;
        if ((error as { statusCode?: number }).statusCode === 413)
          throw new ApiError(413, 'VALIDATION_ERROR', 'request_too_large');
        throw new ApiError(400, 'VALIDATION_ERROR', 'invalid_multipart');
      }
      requireCondition(file, 400, 'file_required');
      requireCondition(file.length <= inputLimit, 413, 'request_too_large');
      const uploader =
        query.bucket === 'gallery-previews'
          ? await deps.db.run(
              actor.id,
              async (tx) =>
                (
                  await tx.optional<{ userName: string }>(
                    'select user_name from profiles where id=$1',
                    [actor.id],
                  )
                )?.userName,
            )
          : undefined;
      const original = file;
      const stageRetouch = async (previewPath: string) => {
        // The preview path hashes the original bytes. Never reconstruct a final from its WebP.
        const path = previewPath.replace(
          /\.webp$/,
          mime === 'image/jpeg' ? '.jpg' : mime === 'image/png' ? '.png' : '.webp',
        );
        const fileName = Array.from(name.replace(/[\\/]/g, '_'))
          .filter((c) => c.charCodeAt(0) >= 32)
          .join('')
          .trim()
          .slice(-200);
        // Commit the attempt before Storage writes so interrupted transfers are tracked.
        // Retrying a known path refreshes its grace period without losing its history.
        await deps.db.run(actor.id, (tx) =>
          tx.execute(
            `insert into private.retouch_originals(preview_path,booking_id,storage_path,file_name,mime_type,size_bytes,edit_round)
           values($1,$2,$3,$4,$5,$6,$7) on conflict(preview_path) do update set created_at=clock_timestamp()`,
            [
              previewPath,
              query.scopeId,
              path,
              fileName || path.split('/').pop(),
              mime,
              original.length,
              query.retouchRound,
            ],
          ),
        );
        await media.put('deliveries', path, original, mime, true);
      };
      const result =
        query.bucket === 'portfolio-images'
          ? await media.upload(query.bucket, prefix, file, mime, (path) =>
              deps.db.run(actor.id, (tx) =>
                tx.execute(
                  'insert into private.pending_portfolio_uploads(storage_path) values ($1)',
                  [path],
                ),
              ),
            )
          : query.retouchRound || uploader
            ? await media.upload(
                query.bucket,
                prefix,
                file,
                mime,
                query.retouchRound ? stageRetouch : undefined,
                uploader,
              )
            : await media.upload(query.bucket, prefix, file, mime);
      return reply.code(201).send({ data: outputSchema.parse(result) });
    });
  },
};
