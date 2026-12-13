-- The replacement upload route previously assigned AI-edit provenance to every replacement.
update public.gallery_images
set provenance = 'captured'
where original_image_id is not null
  and provenance = 'manipulated';
