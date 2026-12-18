import { studioProfessionalSql } from './catalog.js';

// Pending invites are the source of truth, including those sent before
// notifications supported them. The invitation UUID doubles as the notice ID.
const pending = `from private.project_invitations i
  join creative_projects c on c.id=i.project_id and c.deleted_at is null
  join profiles p on p.id=i.invited_by
  where i.user_id=$1 and (i.studio_id is null or private.is_manager(i.studio_id)) and i.response is null`;

export const inbox = `with inbox as not materialized (
  select id,recipient_id,booking_id,studio_id,event,due_at,created_at,read_at,
    null::text as project_title, null::text as inviter
  from notifications
  where recipient_id=$1 and event <> 'projectInvitation'
    and (event not in ('newInvitation','invitationUpdated') or ${studioProfessionalSql('$1')})
  union all
  select i.id,i.user_id,null,null,'projectInvitation',null,i.created_at,
    (select n.read_at from notifications n where n.id=i.id
      and n.recipient_id=i.user_id and n.event='projectInvitation'),
    c.title,p.display_name
  ${pending}
)`;

// Only persist a read receipt. Neither a read nor a pending invitation grants
// membership. Repeated and concurrent reads keep the original timestamp.
const receipt = `insert into notifications(id,recipient_id,event,created_at,read_at)
  select i.id,i.user_id,'projectInvitation',i.created_at,now() ${pending}`;

export const readAll = `with receipts as (
  ${receipt} on conflict (id) do nothing
) update notifications set read_at=now() where recipient_id=$1 and read_at is null`;

export const readOne = `with receipt as (
  ${receipt} and i.id=$2
  on conflict (id) do update set read_at=coalesce(notifications.read_at,now())
    where notifications.recipient_id=$1 and notifications.event='projectInvitation'
  returning *
), regular as (
  update notifications set read_at=coalesce(read_at,now())
  where recipient_id=$1 and id=$2 and event <> 'projectInvitation' returning *
) select * from receipt union all select * from regular`;
