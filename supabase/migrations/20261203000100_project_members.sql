create table public.project_members (
  project_id uuid not null references public.creative_projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index idx_project_members_user on public.project_members(user_id);

alter table public.project_members enable row level security;
revoke all on public.project_members from public, anon, authenticated;
grant select on public.project_members to authenticated;
grant all on public.project_members to service_role;

-- Membership grants details access without granting AI or booking participation.
create function private.can_read_project_details(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_read_project(pid) or exists (
    select 1 from public.project_members m
    join public.creative_projects p on p.id = m.project_id
    where m.project_id = pid and m.user_id = auth.uid() and p.deleted_at is null
  );
$$;
revoke all on function private.can_read_project_details(uuid) from public;
grant execute on function private.can_read_project_details(uuid) to anon, authenticated, service_role;

drop policy projects_read on public.creative_projects;
create policy projects_read on public.creative_projects for select
  using (private.can_read_project_details(id));

create policy project_members_read on public.project_members for select to authenticated
  using (private.can_read_project_details(project_id));
