-- Existing proofs, album layouts, Drive files and archives have no single source.
alter table public.gallery_images
  add column original_image_id uuid references public.gallery_images(id),
  add constraint chk_gallery_images_replacement
    check (original_image_id is null or (proof_round > 1 and original_image_id <> id)),
  add constraint uq_gallery_images_original_round unique (original_image_id, proof_round);

alter table public.deliveries
  add column original_image_id uuid references public.gallery_images(id),
  add constraint chk_deliveries_replacement
    check (original_image_id is null or selection_round is not null),
  add constraint uq_deliveries_original_round unique (original_image_id, selection_round);

-- Drive links participate in the same approval, visibility and delivery checks as files.
alter table public.deliveries
  add column drive_url text,
  alter column storage_path drop not null,
  alter column mime_type drop not null,
  drop constraint if exists deliveries_mime_type_check,
  add constraint chk_deliveries_mime_type check (mime_type in
    ('image/jpeg','image/png','image/webp','application/zip','application/octet-stream')),
  add constraint chk_deliveries_source check (
    (drive_url is null and storage_path is not null and mime_type is not null)
    or (drive_url is not null and storage_path is null and mime_type is null
        and original_image_id is null and selection_round is not null and size_bytes is null
        and length(drive_url) <= 2048 and drive_url ~ '^https://drive[.]google[.]com/(drive/(u/[0-9]+/)?folders/|file/(u/[0-9]+/)?d/)[A-Za-z0-9_-]+')
  );
create unique index idx_deliveries_drive_per_round on public.deliveries
  (booking_id, selection_round, (substring(drive_url from '/(?:folders|d)/([A-Za-z0-9_-]+)')))
  where drive_url is not null;

-- Superseded Drive links stay private even after a later round is delivered.
create policy deliveries_drive_current_round on public.deliveries as restrictive
  for select using (
    drive_url is null or exists (
      select 1 from public.galleries g
      where g.booking_id = deliveries.booking_id and g.round = deliveries.selection_round
    )
  );

alter table public.gallery_drive_sources
  drop constraint gallery_drive_sources_url_check,
  add constraint chk_gallery_drive_sources_url check (
    length(url) <= 2048 and (
      url ~ '^https://drive[.]google[.]com/drive/(u/[0-9]+/)?folders/[A-Za-z0-9_-]+'
      or (round > 1 and url ~ '^https://drive[.]google[.]com/file/(u/[0-9]+/)?d/[A-Za-z0-9_-]+')
    )
  );
create unique index idx_gallery_drive_file_per_round on public.gallery_drive_sources
  (gallery_id, round, (substring(url from '/d/([A-Za-z0-9_-]+)')))
  where url like 'https://drive.google.com/file/%';
