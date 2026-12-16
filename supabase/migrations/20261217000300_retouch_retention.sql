-- Unknown historical uploads stay unclassified. Only newly tracked attempts
-- with a known edit round can expire as never attached.
alter table private.retouch_originals
  add column edit_round integer check (edit_round > 1),
  add column selected_image_id uuid;

update private.retouch_originals o
set edit_round = i.proof_round, selected_image_id = i.original_image_id
from public.gallery_images i join public.galleries g on g.id = i.gallery_id
where o.preview_path = i.storage_path and o.booking_id = g.booking_id
  and i.original_image_id is not null and i.proof_round > 1;

-- Keep the previous path's association when another upload replaces it in
-- the same round. The original image ID is historical, not a deletion cascade.
create function private.track_retouch_attachment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.retouch_originals o
    set edit_round = new.proof_round, selected_image_id = new.original_image_id
    from public.galleries g
    where g.id = new.gallery_id and g.booking_id = o.booking_id
      and o.preview_path = new.storage_path;
  return new;
end;
$$;
revoke all on function private.track_retouch_attachment() from public, anon, authenticated;
create trigger track_retouch_attachment
  after insert or update of storage_path on public.gallery_images
  for each row when (new.original_image_id is not null)
  execute function private.track_retouch_attachment();
