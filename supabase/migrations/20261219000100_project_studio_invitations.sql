alter table private.project_invitations add column studio_id uuid references public.studios(id);

-- next statement
drop index private.uq_project_invitations_pending;

-- next statement
create unique index uq_project_invitations_pending on private.project_invitations(project_id,user_id)
  where response is null and studio_id is null;

-- next statement
create unique index uq_project_studio_invitation on private.project_invitations(project_id,studio_id)
  where studio_id is not null and (response is null or response='accepted');

-- next statement
-- A studio representative does not join as an individual photographer.
create function private.represents_project_studio(pid uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.project_invitations i
    where i.project_id=pid and i.response='accepted' and i.studio_id is not null
      and i.user_id=auth.uid() and private.is_manager(i.studio_id));
$$;

-- next statement
revoke all on function private.represents_project_studio(uuid) from public,anon,authenticated,service_role;

-- next statement
create trigger create_studio_project_group after update of response on private.project_invitations
  for each row when (new.studio_id is not null and new.response='accepted')
  execute function private.ensure_project_group();

-- next statement
create or replace function private.can_read_project_details(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_read_project(pid) or exists (
    select 1 from public.project_members m
    join public.creative_projects p on p.id = m.project_id
    where m.project_id = pid and m.user_id = auth.uid() and p.deleted_at is null
  ) or exists (
    select 1 from public.creative_projects p where p.id=pid and p.deleted_at is null
      and private.represents_project_studio(pid)
  );
$$;

-- next statement
create or replace function private.can_read_conversation(cid uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.conversations c where c.id=cid and (
    (c.kind='client' and (c.client_id=auth.uid() or private.owns_provider(c.photographer_id,c.studio_id)))
    or (c.kind='studio_team' and exists(select 1 from public.studio_members m join public.studios s on s.id=m.studio_id
      where m.studio_id=c.studio_id and m.user_id=auth.uid() and s.deleted_at is null))
    or (c.kind='project_group' and exists(select 1 from public.creative_projects p where p.id=c.project_id
      and p.deleted_at is null and (p.owner_id=auth.uid() or private.is_manager(p.studio_id)
        or private.represents_project_studio(p.id)
        or exists(select 1 from public.project_members m where m.project_id=p.id and m.user_id=auth.uid()))))
  ));
$$;

-- next statement
create or replace function private.snapshot_project_roster(pid uuid, locked_at timestamptz, first_booking uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.creative_projects set roster_locked_at=locked_at where id=pid and roster_locked_at is null;
  if not found then raise exception 'roster_locked' using errcode='23514'; end if;
  insert into private.project_roster(project_id,photographer_id,studio_id,member_required)
    select pid,ph.id,null,true from public.project_members m
    join public.photographers ph on ph.user_id=m.user_id
    where m.project_id=pid;
  insert into private.project_roster(project_id,photographer_id,studio_id,member_required)
    select pid,null,i.studio_id,false from private.project_invitations i
    where i.project_id=pid and i.studio_id is not null and i.response='accepted';
  insert into private.project_roster(project_id,photographer_id,studio_id,member_required)
    select pid,b.photographer_id,b.studio_id,false from public.bookings b where b.project_id=pid and b.id=first_booking
    on conflict do nothing;
end;
$$;

-- next statement
create or replace function private.guard_project_roster() returns trigger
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
      if exists (select 1 from private.project_invitations i left join public.photographers ph on ph.user_id=i.user_id
                 where i.project_id=pid and i.response is null and (i.studio_id is not null or ph.id is not null)) then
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
      if new.response in ('declined','revoked') and new.studio_id is null then return new; end if;
    end if;
    raise exception 'roster_locked' using errcode='23514';
  end if;
  return new;
end;
$$;
