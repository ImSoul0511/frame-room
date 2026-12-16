-- Preview and delivery buckets share a content hash, never an access policy.
create table private.retouch_originals (
  preview_path text primary key,
  booking_id uuid not null references public.bookings(id),
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes bigint not null check (size_bytes > 0),
  created_at timestamptz not null default now()
);
create index retouch_originals_created on private.retouch_originals(created_at);
revoke all on private.retouch_originals from public, anon, authenticated;
grant select, insert, update, delete on private.retouch_originals to service_role;
