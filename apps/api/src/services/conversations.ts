import type { z } from 'zod';
import type {
  conversationMessageInputSchema,
  quoteInputSchema,
  PrivateQuote,
} from '@frameroom/shared';
import { requireCondition } from '../lib/errors.js';
import type { Transaction } from '../repositories/database.js';
import { manageProvider } from './access.js';

export async function listQuotes(tx: Transaction, conversationId: string) {
  await readConversation(tx, conversationId);
  return tx.rows<PrivateQuote>(
    `select q.id,q.version,q.terms,b.id as booking_id,coalesce(c.photographer_id,c.studio_id) as provider_id,
    case when c.studio_id is null then 'photographer' else 'studio' end as provider_type from conversation_quotes q
    left join bookings b on b.quote_id=q.id
    join conversations c on c.id=q.conversation_id
    where q.conversation_id=$1 and c.kind='client' order by q.version desc limit 20`,
    [conversationId],
  );
}

export async function sendQuote(
  tx: Transaction,
  conversationId: string,
  userId: string,
  terms: z.infer<typeof quoteInputSchema>,
) {
  const pair = await tx.one<ConversationPair>(
    "select client_id,photographer_id,studio_id from conversations where id=$1 and kind='client' and private.can_read_conversation(id) for update",
    [conversationId],
  );
  requireCondition(pair.clientId !== userId);
  await manageProvider(tx, pair.photographerId, pair.studioId);
  requireCondition(
    terms.price * terms.quantity <= 2147483647 &&
      terms.photoCount * terms.quantity <= 10000 &&
      terms.retouchedCount <= terms.photoCount,
    422,
    'invalid_input',
  );
  return tx.one<PrivateQuote>(
    `insert into conversation_quotes(conversation_id,author_id,version,terms)
      select $1,$2,coalesce(max(version),0)+1,$3 from conversation_quotes where conversation_id=$1
      returning id,version,terms,null::uuid as booking_id`,
    [conversationId, userId, JSON.stringify(terms)],
  );
}

export type ConversationPair = {
  clientId: string;
  photographerId: string | null;
  studioId: string | null;
};

export async function findOrCreateConversation(tx: Transaction, pair: ConversationPair) {
  const { clientId, photographerId, studioId } = pair;
  await tx.execute('select pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `${clientId}:${photographerId ?? studioId}`,
  ]);
  const existing = await tx.optional<{ id: string }>(
    `select id from conversations where client_id=$1
     and photographer_id is not distinct from $2::uuid and studio_id is not distinct from $3::uuid`,
    [clientId, photographerId, studioId],
  );
  if (existing) return existing;
  return tx.one<{ id: string }>(
    'insert into conversations(client_id, photographer_id, studio_id) values($1,$2,$3) returning id',
    [clientId, photographerId, studioId],
  );
}

export async function contact(tx: Transaction, pair: ConversationPair) {
  const result = await tx.one<{ visible: boolean; owns: boolean }>(
    'select private.provider_visible($1,$2) as visible, private.owns_provider($1,$2) as owns',
    [pair.photographerId, pair.studioId],
  );
  requireCondition(result.visible, 404, 'provider_not_found');
  requireCondition(!result.owns, 422, 'self_booking');
  return findOrCreateConversation(tx, pair);
}

export async function readConversation(tx: Transaction, id: string) {
  const { allowed } = await tx.one<{ allowed: boolean }>(
    'select private.can_read_conversation($1) as allowed',
    [id],
  );
  requireCondition(allowed, 404, 'not_found');
}

export async function postBookingInvitation(tx: Transaction, bookingId: string) {
  // The booking insert holds the pair lock. The conversation trigger links any missing booking IDs.
  await tx.execute(
    `insert into conversations(client_id,photographer_id,studio_id)
     select client_id,photographer_id,studio_id from bookings where id=$1 and conversation_id is null
     on conflict on constraint uq_conversation_pair do nothing`,
    [bookingId],
  );
  await tx.execute(
    `insert into room_messages(conversation_id,sender_id,submission_id,text,type,created_at)
     select conversation_id,client_id,id,'booking_requested','system',created_at from bookings where id=$1
     on conflict on constraint uq_message_submission do nothing`,
    [bookingId],
  );
}

const directIncoming = (scope: string) => `select m.id from room_messages m
       where m.conversation_id=c.id ${scope} and m.sender_id <> auth.uid()
         and (c.studio_id is null or c.client_id=auth.uid() or m.sender_id=c.client_id
           or m.room_id is not null)
         and (m.type <> 'system' or m.text = 'booking_requested')
         and private.can_read_conversation_message(m.id)
       order by m.created_at desc, m.id desc limit 1`;
const teamIncoming = `select m.id from room_messages m where m.conversation_id=c.id
         and m.sender_id <> auth.uid() and private.can_read_conversation_message(m.id)
       order by m.created_at desc,m.id desc limit 1`;
const roomIncoming = `select m.id from room_messages m where m.room_id=r.id and m.sender_id <> auth.uid()
         and m.type <> 'system' and private.can_read_conversation_message(m.id)
       order by m.created_at desc, m.id desc limit 1`;

export function listConversations(
  tx: Transaction,
  directOnly = false,
  studioId: string | null = null,
  id: string | null = null,
) {
  const scope = directOnly ? 'and m.room_id is null' : '';
  return tx.rows<
    ConversationPair & {
      id: string;
      canReplyAsStudio: boolean;
      latestIncomingMessageId: string | null;
      latestMessageAt: string | null;
    }
  >(
    `select c.*, p.display_name as client_name, p.avatar_path as client_avatar_path,
       coalesce(s.name, ph.display_name) as provider_name,
       coalesce(to_jsonb(s)->>'avatar_path', pp.avatar_path) as provider_avatar_path,
       (c.studio_id is not null and c.client_id <> auth.uid()) as can_reply_as_studio,
       latest_incoming.id as latest_incoming_message_id,
       (select max(m.created_at) from room_messages m where m.conversation_id=c.id ${scope})
         as latest_message_at
     from conversations c join profiles p on p.id=c.client_id
     left join studios s on s.id=c.studio_id left join photographers ph on ph.id=c.photographer_id
     left join profiles pp on pp.id=ph.user_id
     left join lateral (
       ${directIncoming(scope)}
     ) latest_incoming on true
     where c.kind='client' and private.can_read_conversation(c.id)
       and ($1::uuid is null or (c.studio_id=$1 and c.client_id<>auth.uid())) and ($2::uuid is null or c.id=$2)
     order by latest_message_at desc nulls last, c.created_at desc, c.id desc limit 100`,
    [studioId, id],
  );
}

export function listTeamConversations(tx: Transaction, studioId?: string) {
  return tx.rows(
    `select c.*, p.studio_id as project_studio_id, coalesce(p.title,s.name) as title, coalesce(p.title,s.name) as provider_name, s.name as studio_name, '' as client_name,
      to_jsonb(s)->>'avatar_path' as provider_avatar_path,
      latest.id as latest_incoming_message_id,
      (select max(m.created_at) from room_messages m where m.conversation_id=c.id) as latest_message_at
     from conversations c left join creative_projects p on p.id=c.project_id
     left join studios s on s.id=coalesce(c.studio_id,p.studio_id)
     left join lateral (
       ${teamIncoming}
     ) latest on true
     where c.kind in ('studio_team','project_group') and private.can_read_conversation(c.id)
       and ($1::uuid is null or (coalesce(c.studio_id,p.studio_id)=$1 and s.deleted_at is null
         and exists (select 1 from studio_members m where m.studio_id=$1 and m.user_id=auth.uid())))
     order by latest_message_at desc nulls last,c.created_at desc,c.id desc`,
    [studioId ?? null],
  );
}

export function findStudioTeam(tx: Transaction, studioId: string) {
  return tx.one<{ id: string }>(
    `select id from conversations
     where studio_id=$1 and kind='studio_team' and private.can_read_conversation(id)`,
    [studioId],
  );
}

// The booking creates its shoot room at confirmation, even before anyone sends a message.
const readableRoom = `private.can_read_booking(b.id) and
  (private.can_read_room(r.id) or private.can_read_conversation(b.conversation_id))`;

// The badge needs only the newest incoming ID per visible thread. Match the inbox page limits.
export function messageActivity(tx: Transaction) {
  return tx.rows<{ id: string; latestIncomingMessageId: string }>(`
    with direct as (
      select c.id,c.studio_id,c.client_id from conversations c
      where c.kind='client' and private.can_read_conversation(c.id)
      order by (select max(m.created_at) from room_messages m where m.conversation_id=c.id and m.room_id is null) desc nulls last,c.created_at desc,c.id desc limit 100
    ), rooms as (
      select r.id from shoot_rooms r join bookings b on b.id=r.booking_id
      where ${readableRoom}
      order by (select max(m.created_at) from room_messages m where m.room_id=r.id) desc nulls last,r.created_at desc,r.id desc limit 100
    )
    select c.id, latest.id as latest_incoming_message_id from direct c
      cross join lateral (${directIncoming('and m.room_id is null')}) latest
    union all
    select c.id, latest.id from conversations c
      cross join lateral (${teamIncoming}) latest
      where c.kind in ('studio_team','project_group') and private.can_read_conversation(c.id)
    union all
    select r.id, latest.id from rooms r cross join lateral (${roomIncoming}) latest
  `);
}

export function listProjectThreads(
  tx: Transaction,
  {
    projectId,
    roomId,
    studioId,
  }: { projectId: string | null; roomId: string | null; studioId?: string },
) {
  return tx.rows(
    `select r.id, case when b.status in ('confirmed', 'in_progress', 'proofing', 'delivered') then r.status
         else 'closed' end as room_status, b.id as booking_id, cp.id as project_id,
       cp.title as project_title,
       b.client_id, b.photographer_id, b.studio_id, p.display_name as client_name,
       p.avatar_path as client_avatar_path, coalesce(s.name, ph.display_name) as provider_name,
       coalesce(to_jsonb(s)->>'avatar_path', pp.avatar_path) as provider_avatar_path,
       latest.id as latest_incoming_message_id,
       (select max(m.created_at) from room_messages m where m.room_id=r.id) as latest_message_at
     from shoot_rooms r join bookings b on b.id=r.booking_id
     join creative_projects cp on cp.id=b.project_id join profiles p on p.id=b.client_id
     left join studios s on s.id=b.studio_id left join photographers ph on ph.id=b.photographer_id
     left join profiles pp on pp.id=ph.user_id
     left join lateral (
       ${roomIncoming}
     ) latest on true
     where ${readableRoom} and ($1::uuid is null or cp.id=$1) and ($2::uuid is null or r.id=$2)
       and ($3::uuid is null or (b.studio_id=$3 and b.client_id<>auth.uid() and private.provider_side(b.id)))
     order by latest_message_at desc nulls last,r.created_at desc,r.id desc limit 100`,
    [projectId, roomId, studioId ?? null],
  );
}

export type ConversationMessage = {
  id: string;
  roomId: string | null;
  senderId: string | null;
  text: string;
  storagePath: string | null;
  createdAt: string;
};

export async function listMessages(
  tx: Transaction,
  id: string,
  before: string | null,
  scope: 'all' | 'direct' | 'room' = 'all',
) {
  if (scope === 'room') {
    await tx.one(
      `select r.id from shoot_rooms r join bookings b on b.id=r.booking_id
       where r.id=$1 and ${readableRoom}`,
      [id],
    );
  } else {
    await readConversation(tx, id);
  }
  const contextColumn = scope === 'room' ? 'room_id' : 'conversation_id';
  const directFilter = scope === 'direct' ? 'and m.room_id is null' : '';
  const rows = await tx.rows<
    ConversationMessage & {
      bookingId: string | null;
      senderStudioId: string | null;
      senderName: string | null;
      senderAvatarPath: string | null;
    }
  >(
    `select m.*, coalesce(invitation.id, r.booking_id) as booking_id,
       invitation.service_name as booking_service_name, s.id as sender_studio_id,
       coalesce(s.name, p.display_name) as sender_name,
       case when s.id is null then p.avatar_path else to_jsonb(s)->>'avatar_path' end as sender_avatar_path
     from room_messages m left join shoot_rooms r on r.id=m.room_id
     left join bookings invitation on m.room_id is null and m.type='system' and m.text='booking_requested'
       and invitation.id=m.submission_id and invitation.conversation_id=m.conversation_id
       and private.can_read_booking(invitation.id)
     left join profiles p on p.id=m.sender_id
     left join conversations c on c.id=m.conversation_id and c.kind='client'
       and m.room_id is null and m.type <> 'system' and m.sender_id <> c.client_id
     left join studios s on s.id=c.studio_id
     where m.${contextColumn}=$1 ${directFilter} and private.can_read_conversation_message(m.id)
       and ($2::uuid is null or (m.created_at,m.id) <
          (select m.created_at,m.id from room_messages m where m.id=$2 and m.${contextColumn}=$1
           ${directFilter} and private.can_read_conversation_message(m.id)))
     order by m.created_at desc, m.id desc limit 51`,
    [id, before],
  );
  return { items: rows.slice(0, 50), before: rows.length > 50 ? rows[49].id : null };
}

export async function persistMessage(
  tx: Transaction,
  actorId: string,
  conversationId: string,
  roomId: string | null,
  input: z.output<typeof conversationMessageInputSchema>,
) {
  const created = await tx.optional<ConversationMessage>(
    `insert into room_messages(conversation_id,room_id,sender_id,text,storage_path,type,submission_id)
     values($1,$2,$3,$4,$5,$6,$7) on conflict on constraint uq_message_submission do nothing
     returning *`,
    [
      conversationId,
      roomId,
      actorId,
      input.text,
      input.storagePath,
      input.storagePath ? 'image' : 'text',
      input.submissionId,
    ],
  );
  if (created) return created;
  const existing = await tx.optional<ConversationMessage>(
    `select * from room_messages where sender_id=$1 and submission_id=$2
     and conversation_id=$3 and room_id is not distinct from $4::uuid
     and text=$5 and storage_path is not distinct from $6::text`,
    [actorId, input.submissionId, conversationId, roomId, input.text, input.storagePath],
  );
  requireCondition(existing, 409, 'submission_conflict');
  return existing;
}
