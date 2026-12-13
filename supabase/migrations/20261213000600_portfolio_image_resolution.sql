-- Keep existing files valid and allow larger normalized WebP uploads.
alter table public.portfolio_images
  drop constraint portfolio_images_width_check,
  drop constraint portfolio_images_height_check,
  add constraint portfolio_images_width_check check (width between 1 and 2560),
  add constraint portfolio_images_height_check check (height between 1 and 2560);
