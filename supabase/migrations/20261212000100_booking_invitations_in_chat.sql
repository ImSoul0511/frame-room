-- Creating a missing pair also links its older bookings through the existing trigger.
insert into public.conversations(client_id, photographer_id, studio_id)
select distinct client_id, photographer_id, studio_id from public.bookings
where conversation_id is null
on conflict on constraint uq_conversation_pair do nothing;

update public.bookings b set conversation_id = c.id
from public.conversations c
where b.conversation_id is null and c.client_id = b.client_id
  and c.photographer_id is not distinct from b.photographer_id
  and c.studio_id is not distinct from b.studio_id;

-- The booking ID is the idempotency key for the generated system message.
insert into public.room_messages(conversation_id, sender_id, submission_id, text, type, created_at)
select conversation_id, client_id, id, 'booking_requested', 'system', created_at
from public.bookings where conversation_id is not null
on conflict on constraint uq_message_submission do nothing;
