alter table public.services
  add column delivery_days smallint check (delivery_days >= 0),
  add column highlights_days smallint check (highlights_days >= 0),
  add constraint services_highlights_before_delivery_check
    check (highlights_days <= delivery_days);
