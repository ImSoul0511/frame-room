-- Pending invitations never satisfy project, Storage or conversation policies.
create table private.project_invitations (
  id uuid primary key default public.uuid_generate_v7(),
  project_id uuid not null references public.creative_projects(id),
  user_id uuid not null references public.profiles(id),
  invited_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  response text check (response in ('accepted','declined','revoked')),
  responded_at timestamptz,
  check ((response is null) = (responded_at is null))
);
create unique index uq_project_invitations_pending on private.project_invitations(project_id,user_id) where response is null;
create index idx_project_invitations_recipient on private.project_invitations(user_id,created_at) where response is null;
alter table private.project_invitations enable row level security;
revoke all on private.project_invitations from public,anon,authenticated;
grant select,insert,update on private.project_invitations to service_role;
