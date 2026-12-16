-- Personal list visibility only. Project and booking access remain unchanged.
create table private.project_archives (
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null references public.creative_projects(id) on delete cascade,
  archived_at timestamptz not null default now(),
  primary key (user_id, project_id)
);
create index project_archives_project_idx on private.project_archives(project_id);
revoke all on private.project_archives from public, anon, authenticated;
grant select, insert, delete on private.project_archives to service_role;
