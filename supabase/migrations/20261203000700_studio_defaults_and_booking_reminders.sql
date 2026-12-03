alter table public.photographers alter column availability_public set default true;
alter table public.studios alter column availability_public set default true;

create function private.create_studio_team_conversation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.conversations(studio_id, kind) values (new.id, 'studio_team')
    on conflict on constraint uq_conversation_pair do nothing;
  return new;
end;
$$;
revoke all on function private.create_studio_team_conversation() from public, anon, authenticated;
create trigger create_studio_team_conversation after insert on public.studios
  for each row execute function private.create_studio_team_conversation();

insert into public.conversations(studio_id, kind)
select id, 'studio_team' from public.studios where deleted_at is null
on conflict on constraint uq_conversation_pair do nothing;

alter table public.services
  add column preview_days smallint check (preview_days >= 0),
  add column selection_days smallint check (selection_days >= 0),
  add constraint services_proofing_deadlines_in_order check (
    (preview_days is null or selection_days is null or preview_days <= selection_days)
    and (preview_days is null or delivery_days is null or preview_days <= delivery_days)
    and (selection_days is null or delivery_days is null or selection_days <= delivery_days)
  );

alter table public.notifications add column due_at timestamptz;
create unique index notifications_booking_reminder_due_idx
  on public.notifications (booking_id, recipient_id, event, due_at) where due_at is not null;

create function private.guard_booking_production() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status = 'confirmed' and new.status = 'in_progress' and new.scheduled_end > now() then
    raise exception 'invalid_transition' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger guard_booking_production before update of status on public.bookings
  for each row execute function private.guard_booking_production();

create or replace function private.notify_booking_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.notify_booking_parties(new.id, 'newBooking', auth.uid());
  elsif new.status = 'delivered' and old.status <> 'delivered' then
    perform private.notify_booking_parties(new.id, 'retouchedPhotosDelivered', auth.uid());
  elsif new.status is distinct from old.status and new.status not in ('in_progress', 'proofing') then
    perform private.notify_booking_parties(new.id, 'bookingUpdated', auth.uid());
  elsif new.status in ('confirmed', 'in_progress') and
    (new.scheduled_start, new.scheduled_end) is distinct from (old.scheduled_start, old.scheduled_end) then
    perform private.notify_booking_parties(new.id, 'shootTimeChanged', auth.uid());
  end if;
  return new;
end;
$$;
drop trigger notify_booking_status on public.bookings;
create trigger notify_booking_status after insert or update of status, scheduled_start, scheduled_end
  on public.bookings for each row execute function private.notify_booking_status();

create function private.notify_gallery_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'open_for_selection' and new.round = 1 and new.status <> old.status then
    insert into public.notifications(recipient_id, booking_id, event)
      select client_id, id, 'previewsReady' from public.bookings where id = new.booking_id;
  elsif new.status = 'selection_submitted' and new.status <> old.status then
    perform private.notify_booking_parties(new.booking_id, 'selectionSubmitted', auth.uid());
  end if;
  return new;
end;
$$;
revoke all on function private.notify_gallery_status() from public, anon, authenticated;
create trigger notify_gallery_status after update of status on public.galleries
  for each row execute function private.notify_gallery_status();

create index bookings_production_due_idx on public.bookings (scheduled_end, id)
  where status = 'confirmed' and agreed_brief_version is not null;

create function public.frameroom_update_booking_schedule() returns void
language plpgsql security definer set search_path = '' as $$
declare checked_at timestamptz := statement_timestamp();
begin
  if auth.uid() is not null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with eligible as (
    select id from public.bookings
    where status = 'confirmed' and agreed_brief_version is not null and scheduled_end <= checked_at
    order by scheduled_end, id limit 100 for update skip locked
  )
  update public.bookings b set status = 'in_progress', version = b.version + 1
  from eligible where b.id = eligible.id;

  with active as (
    select b.*, g.status as gallery_status, g.round
    from public.bookings b left join public.galleries g on g.booking_id = b.id
    where b.status in ('confirmed', 'in_progress', 'proofing')
  ), upcoming as (
    select b.id, b.client_id, b.photographer_id, b.studio_id, event.name, event.due_at, event.audience
    from active b
    cross join lateral (values
      ('shootTomorrow', b.scheduled_start, 'both', b.status = 'confirmed' and b.scheduled_start > checked_at + interval '1 hour'),
      ('shootInOneHour', b.scheduled_start, 'both', b.status = 'confirmed' and b.scheduled_start <= checked_at + interval '1 hour'),
      ('previewDueSoon', b.scheduled_end + (b.service_snapshot->>'previewDays')::int * interval '24 hours', 'provider', b.gallery_status = 'draft'),
      ('selectionDueSoon', b.scheduled_end + (b.service_snapshot->>'selectionDays')::int * interval '24 hours', 'client', b.gallery_status = 'open_for_selection' and b.round = 1),
      ('highlightsDueSoon', b.scheduled_end + (b.service_snapshot->>'highlightsDays')::int * interval '24 hours', 'provider', true),
      ('retouchDueSoon', b.scheduled_end + (b.service_snapshot->>'deliveryDays')::int * interval '24 hours', 'provider', true)
    ) event(name, due_at, audience, awaiting)
    where event.awaiting and event.due_at > checked_at and event.due_at <= checked_at + interval '24 hours'
  )
  insert into public.notifications(recipient_id, booking_id, event, due_at)
  select recipients.id, b.id, b.name, b.due_at from upcoming b
  cross join lateral (
    select b.client_id as id where b.audience in ('client', 'both')
    union select p.user_id from public.photographers p where p.id = b.photographer_id and b.audience <> 'client'
    union select m.user_id from public.studio_members m
      where m.studio_id = b.studio_id and m.role = 'manager' and b.audience <> 'client'
    union select p.user_id from public.booking_team t
      join public.photographers p on p.id = t.photographer_id
      join public.studio_members m on m.user_id = p.user_id and m.studio_id = b.studio_id
      where t.booking_id = b.id and b.audience <> 'client'
  ) recipients
  on conflict (booking_id, recipient_id, event, due_at) where due_at is not null do nothing;
end;
$$;
revoke all on function public.frameroom_update_booking_schedule() from public, anon, authenticated;
grant execute on function public.frameroom_update_booking_schedule() to service_role;
