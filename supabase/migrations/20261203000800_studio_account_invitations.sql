alter table public.studio_invitations
  add column recipient_user_id uuid references public.profiles(id),
  alter column photographer_id drop not null;

update public.studio_invitations i set recipient_user_id = p.user_id
from public.photographers p where p.id = i.photographer_id;

alter table public.studio_invitations
  alter column recipient_user_id set not null,
  add constraint studio_invitations_photographer_role_check
    check (role <> 'photographer' or photographer_id is not null);

drop index public.uq_pending_invitation;
create unique index uq_pending_invitation on public.studio_invitations(studio_id, recipient_user_id)
  where status = 'pending';
create index studio_invitations_pending_recipient_idx on public.studio_invitations(recipient_user_id)
  where status = 'pending';

create function private.set_studio_invitation_recipient() returns trigger
language plpgsql set search_path = '' as $$
declare photographer_user uuid;
begin
  if new.photographer_id is not null then
    select user_id into strict photographer_user from public.photographers where id = new.photographer_id;
    if new.recipient_user_id is not null and new.recipient_user_id <> photographer_user then
      raise exception 'invalid_invitation_recipient' using errcode = '23514';
    end if;
    new.recipient_user_id := photographer_user;
  end if;
  return new;
end;
$$;
create trigger set_studio_invitation_recipient
  before insert or update of recipient_user_id, photographer_id on public.studio_invitations
  for each row execute function private.set_studio_invitation_recipient();

alter policy invitations_read on public.studio_invitations
  using (private.is_manager(studio_id) or recipient_user_id = auth.uid());

create or replace function private.audit_studio_invitation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare previous_status text; notification_user uuid; notification_event text;
begin
  if tg_op = 'INSERT' then
    notification_user := new.recipient_user_id;
    notification_event := 'newInvitation';
  else
    previous_status := old.status::text;
    if new.status = old.status then return null; end if;
    notification_user := new.invited_by;
    notification_event := 'invitationUpdated';
  end if;
  insert into private.studio_events(studio_id,actor_id,member_id,event,previous_value,next_value)
    values(new.studio_id,auth.uid(),new.recipient_user_id,'invitation',previous_status,new.status::text);
  if notification_user is distinct from auth.uid() then
    insert into public.notifications(recipient_id,studio_id,event)
      values(notification_user,new.studio_id,notification_event);
  end if;
  return null;
end;
$$;
