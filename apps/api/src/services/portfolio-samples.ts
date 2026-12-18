import { z } from 'zod';
import { idSchema, genreSchema, type Booking } from '@frameroom/shared';
import { requireCondition } from '../lib/errors.js';
import type { Transaction } from '../repositories/database.js';
import { booking, providerSide, manageProvider } from './access.js';
import {
  addPortfolioImage,
  createPersonalPortfolio,
  createStudioPortfolio,
  requirePortfolioOwnership,
} from './catalog.js';
import { portfolioImageInputSchema } from '../schemas/catalog.js';
import type { VerifyPortfolioUpload } from '../lib/portfolio-upload.js';
import type { MediaService } from './media.js';
import { bookingEvent } from './booking-event.js';

export const sampleAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('request'), studioId: idSchema.optional() }),
  z.object({
    action: z.enum(['approve', 'decline']),
    photographerId: idSchema.optional(),
    studioId: idSchema.optional(),
  }),
  z.object({
    action: z.literal('copy'),
    portfolioId: idSchema.optional(),
    studioId: idSchema.optional(),
    photo: portfolioImageInputSchema
      .pick({ caption: true, provenance: true, tagIds: true })
      .optional(),
  }),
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

export function listSampleBookings(tx: Transaction, userId: string, studioId?: string) {
  return tx.rows(
    `select b.id,project.id as project_id,project.title as project_title,b.service_name,b.scheduled_start,c.display_name as client_name,
       c.user_name as client_user_name,c.avatar_path as client_avatar_path,
       photos.photo_count,photos.requests
     from bookings b join profiles c on c.id=b.client_id
     left join creative_projects project on project.id=b.project_id and project.deleted_at is null and private.can_read_project_details(project.id)
     join (select id,user_id from photographers where $2::uuid is null union all select s.id,$1::uuid from studios s where s.id=$2 and private.is_manager(s.id)) p on p.user_id=$1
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
           and (case when $2::uuid is null then e.details->>'photographerId' else e.details->>'studioId' end)=p.id::text
         order by e.details->>'deliveryId',e.created_at desc,e.id desc
       ) latest on latest.delivery_id=d.id::text
       where d.booking_id=b.id and ${sampleFile}
     ) photos
     where b.status='completed' and b.client_id<>$1
       and private.can_read_booking(b.id) and private.provider_side(b.id)
       and (b.studio_id=$2 or b.photographer_id=p.id or exists (
         select 1 from booking_attendance a where a.booking_id=b.id and a.photographer_id=p.id))
     order by b.scheduled_start desc,b.id`,
    [userId, studioId ?? null],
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
  studioScope?: string,
) {
  const client = b.clientId === userId;
  const studio =
    !client && isProvider && b.studioId && studioScope === b.studioId
      ? await tx.optional<{ id: string }>(
          'select id from studios where id=$1 and private.is_manager(id)',
          [b.studioId],
        )
      : undefined;
  const me = studio ?? (!client && isProvider ? await photographer(tx, b, userId) : undefined);
  if (!client && !me) return null;
  const requests = await tx.rows<Sample>(
    `select distinct on (e.details->>'deliveryId',ph.id)
      e.details->>'deliveryId' as delivery_id, ph.id as photographer_id,ph.display_name,ph.studio_id,
      e.details->>'status' as status,case when ph.id=$2 then e.details->>'portfolioId' end as portfolio_id
    from private.booking_events e join (
      select id,display_name,null::uuid as studio_id from photographers
      union all select id,name,id from studios
    ) ph on ph.id::text=coalesce(e.details->>'studioId',e.details->>'photographerId')
    where e.booking_id=$1 and e.event='portfolio_sample' and ($3 or ph.id=$2)
    order by e.details->>'deliveryId',ph.id,e.created_at desc,e.id desc`,
    [b.id, me?.id ?? null, client],
  );
  return { requests, photographerId: me?.id, ...(studio ? { studioId: studio.id } : {}) };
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
  const studioId = input.studioId;
  if (studioId) requireCondition(studioId === b.studioId);
  if (input.action === 'request' || input.action === 'copy') {
    requireCondition(b.clientId !== userId);
    await providerSide(tx, b.id);
    if (studioId) {
      await manageProvider(tx, null, studioId);
      photographerId = studioId;
    } else {
      const person = await photographer(tx, b, userId);
      requireCondition(person);
      photographerId = person.id;
    }
  } else {
    requireCondition(b.clientId === userId);
    requireCondition(studioId || input.photographerId);
    photographerId = (studioId ?? input.photographerId)!;
  }
  const last = await tx.optional<Pick<Sample, 'status'>>(
    `select details->>'status' as status from private.booking_events
     where booking_id=$1 and event='portfolio_sample' and details->>'deliveryId'=$2 and (case when $4::boolean then details->>'studioId' else details->>'photographerId' end)=$3
     order by created_at desc,id desc limit 1`,
    [b.id, deliveryId, photographerId, Boolean(studioId)],
  );
  const expected =
    input.action === 'request' ? undefined : input.action === 'copy' ? 'approved' : 'pending';
  requireCondition(
    last?.status === expected || (input.action === 'copy' && last?.status === 'copied'),
    409,
    'stale_version',
  );
  const status = (
    { request: 'pending', approve: 'approved', decline: 'declined', copy: 'copied' } as const
  )[input.action];
  let copy;
  if (input.action === 'copy') {
    const portfolioId =
      input.portfolioId ??
      (
        await (
          studioId
            ? (
                tx: Transaction,
                userId: string,
                data: Parameters<typeof createPersonalPortfolio>[2],
              ) => createStudioPortfolio(tx, userId, studioId, data)
            : createPersonalPortfolio
        )(tx, userId, {
          title: b.serviceName.slice(0, 120),
          description: '',
          genre:
            z.object({ genre: genreSchema }).safeParse(b.serviceSnapshot).data?.genre ?? 'portrait',
          status: 'draft',
        })
      ).id;
    await tx.one(
      `select id from portfolios where id=$1 and ${studioId ? 'studio_id' : 'photographer_id'}=$2 and status in ('draft','published') and deleted_at is null for update`,
      [portfolioId, photographerId],
    );
    const existing = await tx.rows<{ imageId: string }>(
      `select i.id as image_id from portfolio_images i
       join private.booking_events e on e.details->>'imageId'=i.id::text
       where i.portfolio_id=$1 and e.booking_id=$2 and e.event='portfolio_sample'
         and e.details->>'deliveryId'=$3
         and (case when $5::boolean then e.details->>'studioId' else e.details->>'photographerId' end)=$4
       limit 1`,
      [portfolioId, b.id, deliveryId, photographerId, Boolean(studioId)],
    );
    if (existing.length)
      return { status: 'copied' as const, portfolioId, imageId: existing[0].imageId };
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
      portfolioImageInputSchema.parse({ ...input.photo, storagePath }),
      services.verify,
    );
    copy = { portfolioId, imageId: image.id };
  }
  await bookingEvent(tx, b.id, userId, 'portfolio_sample', {
    deliveryId,
    ...(studioId ? { studioId } : { photographerId }),
    status,
    ...copy,
  });
  if (status !== 'copied') {
    if (studioId)
      await tx.execute(
        `insert into notifications(recipient_id,booking_id,event)
       select distinct recipient,$1,'photoPermission_'||$3 from (
         select b.client_id as recipient from bookings b where b.id=$1 and $3='pending'
         union select sm.user_id from studio_members sm where sm.studio_id=$2 and sm.role='manager' and $3<>'pending'
       ) recipients`,
        [b.id, studioId, status],
      );
    else
      await tx.execute(
        `insert into notifications(recipient_id,booking_id,event)
      select case when $3='pending' then b.client_id else ph.user_id end,b.id,'photoPermission_'||$3
      from bookings b join photographers ph on ph.id=$2 where b.id=$1`,
        [b.id, photographerId, status],
      );
  }
  return { status, ...copy };
}

export async function portfolioSampleSources(tx: Transaction, userId: string, portfolioId: string) {
  await requirePortfolioOwnership(tx, userId, portfolioId);
  return tx.rows<{ bookingId: string; deliveryId: string; imageId: string }>(
    `select distinct e.booking_id, e.details->>'deliveryId' as delivery_id, i.id as image_id
     from portfolio_images i join private.booking_events e
       on e.details->>'imageId'=i.id::text and e.details->>'portfolioId'=$1::text
     where i.portfolio_id=$1::uuid and e.event='portfolio_sample' and e.details->>'status'='copied'`,
    [portfolioId],
  );
}
