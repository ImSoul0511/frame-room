import { z } from 'zod';
import { idSchema, genreSchema, type Booking } from '@frameroom/shared';
import { requireCondition } from '../lib/errors.js';
import type { Transaction } from '../repositories/database.js';
import { booking, providerSide } from './access.js';
import { addPortfolioImage, createPersonalPortfolio } from './catalog.js';
import { portfolioImageInputSchema } from '../schemas/catalog.js';
import type { VerifyPortfolioUpload } from '../lib/portfolio-upload.js';
import type { MediaService } from './media.js';
import { bookingEvent } from './booking-event.js';

export const sampleAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('request') }),
  z.object({ action: z.enum(['approve', 'decline']), photographerId: idSchema }),
  z.object({ action: z.literal('copy'), portfolioId: idSchema.optional() }),
]);

type Sample = {
  deliveryId: string;
  photographerId: string;
  displayName: string;
  status: 'pending' | 'approved' | 'declined' | 'copied';
  portfolioId?: string;
};

// Use the same delivery eligibility for the picker and the consent action.
const sampleFile = `d.drive_url is null and d.mime_type in ('image/jpeg','image/png','image/webp')
  and (d.selection_round is null or d.selection_round=(select g.round from galleries g where g.booking_id=d.booking_id))`;

export function listSampleBookings(tx: Transaction, userId: string) {
  return tx.rows(
    `select b.id,project.id as project_id,project.title as project_title,b.service_name,b.scheduled_start,c.display_name as client_name,
       c.user_name as client_user_name,c.avatar_path as client_avatar_path,
       photos.photo_count,photos.requests
     from bookings b join profiles c on c.id=b.client_id
     left join creative_projects project on project.id=b.project_id and project.deleted_at is null and private.can_read_project_details(project.id)
     join photographers p on p.user_id=$1
     cross join lateral (
       select count(*)::int as photo_count,
         coalesce(jsonb_agg(to_jsonb(latest) order by latest.updated_at desc)
           filter (where latest.delivery_id is not null), '[]'::jsonb) as requests
       from deliveries d
       left join (
         select distinct on (e.details->>'deliveryId')
           e.details->>'deliveryId' as delivery_id, e.details->>'status' as status,
           min(e.created_at) filter (where e.details->>'status'='pending')
             over (partition by e.details->>'deliveryId') as requested_at,
           e.created_at as updated_at
         from private.booking_events e
         where e.booking_id=b.id and e.event='portfolio_sample'
           and e.details->>'photographerId'=p.id::text
         order by e.details->>'deliveryId',e.created_at desc,e.id desc
       ) latest on latest.delivery_id=d.id::text
       where d.booking_id=b.id and ${sampleFile}
     ) photos
     where b.status='completed' and b.client_id<>$1
       and private.can_read_booking(b.id) and private.provider_side(b.id)
       and (b.photographer_id=p.id or exists (
         select 1 from booking_attendance a where a.booking_id=b.id and a.photographer_id=p.id))
     order by b.scheduled_start desc,b.id`,
    [userId],
  );
}

async function photographer(tx: Transaction, b: Booking, userId: string) {
  return tx.optional<{ id: string }>(
    `select p.id from photographers p where p.user_id=$1 and
    (p.id=$2 or exists(select 1 from booking_attendance a where a.booking_id=$3 and a.photographer_id=p.id))`,
    [userId, b.photographerId, b.id],
  );
}

export async function portfolioSamples(
  tx: Transaction,
  b: Booking,
  userId: string,
  isProvider: boolean,
) {
  const client = b.clientId === userId;
  const me = !client && isProvider ? await photographer(tx, b, userId) : undefined;
  if (!client && !me) return null;
  const requests = await tx.rows<Sample>(
    `select distinct on (e.details->>'deliveryId',ph.id)
      e.details->>'deliveryId' as delivery_id, ph.id as photographer_id,ph.display_name,
      e.details->>'status' as status,case when ph.id=$2 then e.details->>'portfolioId' end as portfolio_id
    from private.booking_events e join photographers ph on ph.id::text=e.details->>'photographerId'
    where e.booking_id=$1 and e.event='portfolio_sample' and ($3 or ph.id=$2)
    order by e.details->>'deliveryId',ph.id,e.created_at desc,e.id desc`,
    [b.id, me?.id ?? null, client],
  );
  return { requests, photographerId: me?.id };
}

type CopyServices = {
  media: Pick<MediaService, 'download' | 'upload'>;
  stage: (path: string) => Promise<void>;
  verify: VerifyPortfolioUpload;
};
export async function changeSample(
  tx: Transaction,
  bookingId: string,
  deliveryId: string,
  userId: string,
  input: z.infer<typeof sampleAction>,
  services: CopyServices,
) {
  const b = await booking(tx, bookingId, true);
  requireCondition(b.status === 'completed', 422, 'invalid_transition');
  const file = await tx.one<{ storagePath: string; mimeType: string }>(
    `select d.storage_path,d.mime_type from deliveries d
    where d.booking_id=$1 and d.id=$2 and ${sampleFile}`,
    [b.id, deliveryId],
  );
  let photographerId: string;
  if (input.action === 'request' || input.action === 'copy') {
    requireCondition(b.clientId !== userId);
    await providerSide(tx, b.id);
    const person = await photographer(tx, b, userId);
    requireCondition(person);
    photographerId = person.id;
  } else {
    requireCondition(b.clientId === userId);
    photographerId = input.photographerId;
  }
  const last = await tx.optional<Pick<Sample, 'status'>>(
    `select details->>'status' as status from private.booking_events
     where booking_id=$1 and event='portfolio_sample' and details->>'deliveryId'=$2 and details->>'photographerId'=$3
     order by created_at desc,id desc limit 1`,
    [b.id, deliveryId, photographerId],
  );
  const expected =
    input.action === 'request' ? undefined : input.action === 'copy' ? 'approved' : 'pending';
  requireCondition(last?.status === expected, 409, 'stale_version');
  const status = (
    { request: 'pending', approve: 'approved', decline: 'declined', copy: 'copied' } as const
  )[input.action];
  let copy;
  if (input.action === 'copy') {
    const portfolioId =
      input.portfolioId ??
      (
        await createPersonalPortfolio(tx, userId, {
          title: b.serviceName.slice(0, 120),
          description: '',
          genre:
            z.object({ genre: genreSchema }).safeParse(b.serviceSnapshot).data?.genre ?? 'portrait',
          status: 'draft',
        })
      ).id;
    await tx.one(
      `select id from portfolios where id=$1 and photographer_id=$2 and status='draft' and deleted_at is null for update`,
      [portfolioId, photographerId],
    );
    const bytes = await services.media.download('deliveries', file.storagePath);
    const { storagePath } = await services.media.upload(
      'portfolio-images',
      userId + '/' + portfolioId,
      bytes,
      file.mimeType,
      services.stage,
    );
    const image = await addPortfolioImage(
      tx,
      userId,
      portfolioId,
      portfolioImageInputSchema.parse({ storagePath }),
      services.verify,
    );
    copy = { portfolioId, imageId: image.id };
  }
  await bookingEvent(tx, b.id, userId, 'portfolio_sample', {
    deliveryId,
    photographerId,
    status,
    ...copy,
  });
  if (status !== 'copied') {
    await tx.execute(
      `insert into notifications(recipient_id,booking_id,event)
      select case when $3='pending' then b.client_id else ph.user_id end,b.id,'photoPermission_'||$3
      from bookings b join photographers ph on ph.id=$2 where b.id=$1`,
      [b.id, photographerId, status],
    );
  }
  return { status, ...copy };
}
