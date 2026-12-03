create index idx_portfolio_images_visible_recent
  on public.portfolio_images (created_at desc, id) where not is_hidden;

create index idx_portfolio_images_visible_caption
  on public.portfolio_images (caption, id) where not is_hidden;

create index idx_image_tags_tag_image
  on public.image_tags (tag_id, portfolio_image_id);
