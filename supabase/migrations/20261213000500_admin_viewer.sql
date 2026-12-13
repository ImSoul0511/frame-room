-- Viewer access is limited to the admin API's read endpoints. Keep private.is_admin()
-- exclusive to system_admin for writes, RLS exceptions and booking RPCs.
alter table public.user_roles
  drop constraint user_roles_role_check,
  add constraint user_roles_role_check check (role in ('system_admin', 'admin_viewer'));

revoke insert, update, delete, truncate on public.user_roles from public, anon, authenticated;
