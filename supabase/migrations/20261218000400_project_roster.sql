-- PRJ-03. Apply in one migration transaction after reviewing the read-only audit.
alter table public.creative_projects add column roster_locked_at timestamptz;
alter table public.bookings drop constraint bookings_project_id_key;
create index bookings_project_history on public.bookings(project_id, created_at desc, id desc);
create unique index bookings_effective_photographer on public.bookings(project_id, photographer_id)
  where photographer_id is not null and status not in ('cancelled','rejected');
create unique index bookings_effective_studio on public.bookings(project_id, studio_id)
  where studio_id is not null and status not in ('cancelled','rejected');

-- One immutable provider snapshot. A provider who joined as a member must
-- still be a member to receive another request. Existing contracts survive.
create table private.project_roster (
  project_id uuid not null references public.creative_projects(id) on delete cascade,
  photographer_id uuid references public.photographers(id),
  studio_id uuid references public.studios(id),
  member_required boolean not null,
  check (num_nonnulls(photographer_id,studio_id)=1),
  unique nulls not distinct(project_id,photographer_id,studio_id)
);
alter table private.project_roster enable row level security;
revoke all on private.project_roster from public, anon, authenticated, service_role;
grant select on private.project_roster to service_role;

-- Called only during backfill or under the project's row lock on first insert.
create function private.snapshot_project_roster(pid uuid, locked_at timestamptz, first_booking uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.creative_projects set roster_locked_at=locked_at where id=pid and roster_locked_at is null;
  if not found then raise exception 'roster_locked' using errcode='23514'; end if;
  insert into private.project_roster(project_id,photographer_id,studio_id,member_required)
    select pid,ph.id,null,true from public.project_members m
    join public.photographers ph on ph.user_id=m.user_id
    where m.project_id=pid;
  insert into private.project_roster(project_id,photographer_id,studio_id,member_required)
    select pid,b.photographer_id,b.studio_id,false from public.bookings b where b.project_id=pid and b.id=first_booking
    on conflict do nothing;
end;
$$;
revoke all on function private.snapshot_project_roster(uuid,timestamptz,uuid) from public,anon,authenticated,service_role;

-- Legacy data has one booking per project. Retain actual provider and members,
-- including historical contracts. Never infer membership from a booking or crew.
select private.snapshot_project_roster(project_id,created_at,id)
from public.bookings;

create function private.guard_project_roster() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  pid uuid;
  locked_at timestamptz;
  project_owner uuid;
begin
  if tg_table_name='creative_projects' then
    if old.roster_locked_at is not null and new.roster_locked_at is distinct from old.roster_locked_at then
      raise exception 'roster_locked' using errcode='23514';
    end if;
    return new;
  end if;
  if tg_table_name='bookings' and tg_op='UPDATE' then
    if (old.project_id,old.client_id,old.photographer_id,old.studio_id) is distinct from
       (new.project_id,new.client_id,new.photographer_id,new.studio_id)
       or (old.status in ('cancelled','rejected','completed') and new.status<>old.status) then
      raise exception 'invalid_transition' using errcode='23514';
    end if;
    return new;
  end if;

  pid := case when tg_op='DELETE' then old.project_id else new.project_id end;
  select p.roster_locked_at,p.owner_id into locked_at,project_owner
    from public.creative_projects p where p.id=pid and p.deleted_at is null for no key update;
  if tg_op='DELETE' then return old; end if;
  if not found then raise exception 'not_found' using errcode='P0002'; end if;
  if tg_table_name='bookings' then
    if project_owner is distinct from new.client_id then
      raise exception 'forbidden' using errcode='42501';
    end if;
    if locked_at is null then
      if exists (select 1 from private.project_invitations i join public.photographers ph on ph.user_id=i.user_id
                 where i.project_id=pid and i.response is null) then
        raise exception 'roster_pending' using errcode='23514';
      end if;
      perform private.snapshot_project_roster(pid,clock_timestamp(),new.id);
    elsif not exists (
      select 1 from private.project_roster r
      where r.project_id=pid and (r.photographer_id=new.photographer_id or r.studio_id=new.studio_id)
      and (not r.member_required or exists (
        select 1 from public.project_members m join public.photographers ph on ph.user_id=m.user_id
        where m.project_id=pid and ph.id=r.photographer_id))
    ) then
      raise exception 'roster_ineligible' using errcode='23514';
    end if;
  elsif locked_at is not null then
    if tg_table_name='project_invitations' then
      if new.response in ('declined','revoked') then return new; end if;
    end if;
    raise exception 'roster_locked' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_project_roster() from public,anon,authenticated,service_role;

-- AFTER INSERT sees only successful inserts. A refusal or any subsequent failure
-- rolls back the new booking, notifications and snapshot in the same transaction.
create trigger project_booking_insert after insert on public.bookings
  for each row execute function private.guard_project_roster();
create trigger project_booking_identity before update of project_id,client_id,photographer_id,studio_id,status on public.bookings
  for each row execute function private.guard_project_roster();
create trigger project_member_lock before insert or update or delete on public.project_members
  for each row execute function private.guard_project_roster();
create trigger project_invitation_lock before insert or update on private.project_invitations
  for each row execute function private.guard_project_roster();
create trigger project_permanent_lock before update of roster_locked_at on public.creative_projects
  for each row execute function private.guard_project_roster();
