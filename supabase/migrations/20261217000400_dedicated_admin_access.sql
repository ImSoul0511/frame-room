-- Existing rows, role assignments and moderation policies remain intact.
-- The caller's role row is visible via roles_read independently of these tables.
-- A restrictive policy also covers Realtime reads for former participants.
do $$
declare
  relation_name text;
begin
  foreach relation_name in array array[
    'studio_members', 'studio_invitations', 'studio_resources',
    'creative_projects', 'project_members', 'bookings', 'schedule_entries',
    'booking_resources', 'booking_add_ons', 'booking_team', 'booking_attendance',
    'booking_cancellations', 'brief_versions', 'shoot_rooms', 'room_messages',
    'room_decisions', 'room_milestones', 'conversations', 'conversation_quotes',
    'notifications', 'galleries', 'gallery_images', 'gallery_selections',
    'gallery_round_notes', 'gallery_drive_sources', 'photo_feedback', 'deliveries',
    'ai_messages', 'ai_jobs', 'ai_artifacts', 'ai_actions'
  ] loop
    execute format(
      'create policy business_account_only on public.%I as restrictive
         for select to authenticated
         using (not exists (select 1 from public.user_roles where user_id = (select auth.uid())))',
      relation_name
    );
  end loop;
end $$;

-- Preserve published offerings while excluding private packages of a former provider.
create policy business_account_or_public_service on public.services as restrictive
  for select to authenticated using (
    (is_active and deleted_at is null and private.provider_visible(photographer_id, studio_id))
    or not exists (select 1 from public.user_roles where user_id = (select auth.uid()))
  );

-- Keep existing system_admin moderation reads. A viewer must not gain an
-- owner's exception from an old professional profile or a past booking.
create policy viewer_public_only on public.photographers as restrictive
  for select to authenticated using (
    not is_hidden or not exists (
      select 1 from public.user_roles where user_id = (select auth.uid()) and role = 'admin_viewer'
    )
  );

create policy viewer_public_only on public.studios as restrictive
  for select to authenticated using (
    (not is_hidden and deleted_at is null) or not exists (
      select 1 from public.user_roles where user_id = (select auth.uid()) and role = 'admin_viewer'
    )
  );

-- images_read requires the parent portfolio to pass RLS. In turn,
-- image_tags_read requires the image, and service_portfolios_read requires both parents.
create policy viewer_public_only on public.portfolios as restrictive
  for select to authenticated using (
    (status = 'published' and deleted_at is null and private.provider_visible(photographer_id, studio_id))
    or not exists (
      select 1 from public.user_roles where user_id = (select auth.uid()) and role = 'admin_viewer'
    )
  );

create policy viewer_public_only on public.reviews as restrictive
  for select to authenticated using (
    (not is_hidden and deleted_at is null) or not exists (
      select 1 from public.user_roles where user_id = (select auth.uid()) and role = 'admin_viewer'
    )
  );

-- Viewers use the protected, projected admin API for reports.
create policy no_viewer_direct_read on public.content_reports as restrictive
  for select to authenticated using (not exists (
    select 1 from public.user_roles where user_id = (select auth.uid()) and role = 'admin_viewer'
  ));

create policy no_viewer_direct_read on public.ai_usage as restrictive
  for select to authenticated using (not exists (
    select 1 from public.user_roles where user_id = (select auth.uid()) and role = 'admin_viewer'
  ));

-- Direct Storage reads and uploads must not bypass Fastify. Moderation media is
-- resolved through the authorized server. Already issued signed URLs expire normally.
create policy business_account_only on storage.objects as restrictive
  for all to authenticated
  using (not exists (select 1 from public.user_roles where user_id = (select auth.uid())))
  with check (not exists (select 1 from public.user_roles where user_id = (select auth.uid())));
