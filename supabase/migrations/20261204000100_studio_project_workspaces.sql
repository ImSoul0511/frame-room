alter table public.creative_projects
  alter column owner_id drop not null,
  add column studio_id uuid references public.studios(id),
  add constraint project_one_owner check (num_nonnulls(owner_id,studio_id)=1);
create index creative_projects_studio_idx on public.creative_projects(studio_id) where studio_id is not null;

create or replace function private.can_read_project(pid uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.creative_projects p where p.id=pid and p.deleted_at is null
    and (p.owner_id=auth.uid() or private.is_manager(p.studio_id) or exists (
      select 1 from public.bookings b where b.project_id=p.id and private.provider_side(b.id))));
$$;

alter table public.conversations
  add column project_id uuid references public.creative_projects(id),
  drop constraint uq_conversation_pair,
  add constraint uq_conversation_pair unique nulls not distinct(client_id,photographer_id,studio_id,project_id),
  drop constraint chk_conversation_provider,
  add constraint chk_conversation_provider check(num_nonnulls(photographer_id,studio_id,project_id)=1),
  drop constraint chk_conversation_kind,
  add constraint chk_conversation_kind check(
    (kind='client' and client_id is not null and project_id is null) or
    (kind='studio_team' and client_id is null and studio_id is not null) or
    (kind='project_group' and client_id is null and project_id is not null));

create function private.ensure_project_group() returns trigger
language plpgsql security definer set search_path='' as $$
declare pid uuid;
begin
  if tg_table_name='creative_projects' then pid=new.id; else pid=new.project_id; end if;
  insert into public.conversations(kind,project_id) values('project_group',pid)
    on conflict on constraint uq_conversation_pair do nothing;
  return new;
end $$;
revoke all on function private.ensure_project_group() from public, anon, authenticated;
create trigger create_shared_project_group after insert on public.project_members
  for each row execute function private.ensure_project_group();
create trigger create_internal_project_group after insert on public.creative_projects
  for each row when (new.studio_id is not null) execute function private.ensure_project_group();
insert into public.conversations(kind,project_id)
  select distinct 'project_group',project_id from public.project_members
  on conflict on constraint uq_conversation_pair do nothing;

create or replace function private.can_read_conversation(cid uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.conversations c where c.id=cid and (
    (c.kind='client' and (c.client_id=auth.uid() or private.owns_provider(c.photographer_id,c.studio_id)))
    or (c.kind='studio_team' and exists(select 1 from public.studio_members m join public.studios s on s.id=m.studio_id
      where m.studio_id=c.studio_id and m.user_id=auth.uid() and s.deleted_at is null))
    or (c.kind='project_group' and exists(select 1 from public.creative_projects p where p.id=c.project_id
      and p.deleted_at is null and (p.owner_id=auth.uid() or private.is_manager(p.studio_id)
        or exists(select 1 from public.project_members m where m.project_id=p.id and m.user_id=auth.uid()))))
  ));
$$;
