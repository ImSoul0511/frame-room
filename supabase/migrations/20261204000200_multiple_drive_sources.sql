alter table public.gallery_drive_sources
  add column id uuid not null default public.uuid_generate_v7(),
  add column label text not null default '' check(length(label)<=120),
  drop constraint gallery_drive_sources_pkey,
  add primary key(id);
create unique index gallery_drive_folder_per_round on public.gallery_drive_sources
  (gallery_id,round,(substring(url from '/folders/([A-Za-z0-9_-]+)')));
