create table public.service_portfolios (
  service_id uuid not null references public.services(id) on delete cascade,
  portfolio_id uuid not null references public.portfolios(id) on delete cascade,
  primary key (service_id, portfolio_id)
);
create index idx_service_portfolios_portfolio on public.service_portfolios(portfolio_id);

alter table public.service_portfolios enable row level security;
revoke all on public.service_portfolios from public, anon, authenticated;
grant select on public.service_portfolios to anon, authenticated;
grant all on public.service_portfolios to service_role;

create policy service_portfolios_read on public.service_portfolios for select
  using (exists (
    select 1 from public.services s
    join public.portfolios p on p.id = service_portfolios.portfolio_id
    where s.id = service_portfolios.service_id
      and s.is_active and s.deleted_at is null
      and p.status = 'published' and p.deleted_at is null
      and p.owner_type = s.owner_type
      and p.photographer_id is not distinct from s.photographer_id
      and p.studio_id is not distinct from s.studio_id
      and private.provider_visible(s.photographer_id, s.studio_id)
  ));
