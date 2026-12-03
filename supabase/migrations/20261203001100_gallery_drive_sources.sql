create table public.gallery_drive_sources (
  gallery_id uuid not null references public.galleries(id),
  round integer not null check (round > 0),
  url text not null check (url ~ '^https://drive[.]google[.]com/drive/(u/[0-9]+/)?folders/[A-Za-z0-9_-]+([?].*)?$' and length(url) <= 2048),
  selected_names text[] not null default '{}' check (cardinality(selected_names) <= 10000),
  primary key (gallery_id, round)
);
alter table public.gallery_drive_sources enable row level security;
revoke all on public.gallery_drive_sources from public, anon, authenticated;
grant select, insert, update, delete on public.gallery_drive_sources to service_role;

create or replace function private.can_read_room(rid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shoot_rooms r join public.bookings b on b.id=r.booking_id
    where r.id=rid and b.status in ('confirmed', 'in_progress', 'proofing', 'delivered')
      and private.can_read_booking(b.id));
$$;

create or replace function private.frameroom_transition(
  bid uuid, desired public.booking_status, expected_version integer, reason text default '',
  starts timestamptz default null, ends timestamptz default null, assignee uuid default null,
  resources uuid[] default '{}'
) returns public.bookings language plpgsql security definer set search_path = '' as $$
declare b public.bookings; is_provider boolean; is_client boolean; rid uuid;
begin
  select * into b from public.bookings where id=bid for update;
  if not found then raise exception 'not_found' using errcode='P0002'; end if;
  is_provider=private.provider_side(bid); is_client=b.client_id=auth.uid();
  if not (is_provider or is_client) then raise exception 'forbidden' using errcode='42501'; end if;
  if expected_version<>b.version then raise exception 'stale_version' using errcode='40001'; end if;
  if desired='confirmed' and b.status='pending' and private.owns_provider(b.photographer_id,b.studio_id) then
    if not private.provider_visible(b.photographer_id,b.studio_id) then raise exception 'provider_unavailable' using errcode='23514'; end if;
    perform private.reserve_booking(bid,coalesce(starts,b.scheduled_start),coalesce(ends,b.scheduled_end),coalesce(assignee,b.assigned_photographer_id),resources);
    insert into public.shoot_rooms(booking_id) values(bid) returning id into rid;
    insert into public.galleries(booking_id) values(bid);
  elsif desired='rejected' and b.status='pending' and private.owns_provider(b.photographer_id,b.studio_id) then null;
  elsif desired='cancelled' and ((b.status='pending' and is_client) or (b.status='confirmed' and (is_client or is_provider)) or (b.status='in_progress' and is_provider)) then
    delete from public.schedule_entries where booking_id=bid;
    update public.shoot_rooms set status='closed' where booking_id=bid;
  elsif desired='in_progress' and b.status='confirmed' and is_provider then
    if b.agreed_brief_version is null then raise exception 'brief_required' using errcode='23514'; end if;
  elsif desired='proofing' and b.status='in_progress' and is_provider then
    if not exists (
      select 1 from public.galleries g where g.booking_id=bid and (
        exists (select 1 from public.gallery_images i where i.gallery_id=g.id and i.proof_round=g.round)
        or exists (select 1 from public.gallery_drive_sources d where d.gallery_id=g.id and d.round=g.round)
      )
    ) then raise exception 'gallery_required' using errcode='23514'; end if;
    update public.galleries set status='open_for_selection' where booking_id=bid;
  elsif desired='delivered' and b.status='proofing' and is_provider then
    if not exists(select 1 from public.galleries where booking_id=bid and status='selection_submitted') or not exists(select 1 from public.deliveries where booking_id=bid) then raise exception 'selection_delivery_required' using errcode='23514'; end if;
    update public.galleries set status='finalized' where booking_id=bid;
  elsif desired='completed' and b.status='delivered' and is_client then
    update public.shoot_rooms set status='closed' where booking_id=bid;
  else raise exception 'invalid_transition' using errcode='23514'; end if;
  update public.bookings set status=desired,version=version+1 where id=bid returning * into b;
  insert into public.room_messages(room_id,sender_id,text,type)
    select id,auth.uid(),desired::text || case when reason<>'' then ': '||reason else '' end,'system' from public.shoot_rooms where booking_id=bid;
  return b;
end;
$$;
