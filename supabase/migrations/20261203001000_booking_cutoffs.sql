create or replace function private.guard_booking_production() returns trigger
language plpgsql set search_path = '' as $$
declare checked_at timestamptz := clock_timestamp();
begin
  if old.scheduled_start <= checked_at then
    if (new.scheduled_start, new.scheduled_end, new.quantity, new.agreed_brief_version)
         is distinct from
       (old.scheduled_start, old.scheduled_end, old.quantity, old.agreed_brief_version)
      or (old.status = 'pending' and new.status in ('confirmed', 'rejected'))
      or (new.status = 'cancelled' and old.status <> 'cancelled' and auth.uid() is not null) then
      raise exception 'booking_started' using errcode = '23514';
    end if;
  end if;
  if old.status = 'confirmed' and new.status = 'in_progress'
    and (old.scheduled_end > checked_at or old.scheduled_end + interval '24 hours' <= checked_at) then
    raise exception 'shoot_confirmation_closed' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger guard_booking_production on public.bookings;
create trigger guard_booking_production
  before update of status, scheduled_start, scheduled_end, quantity, agreed_brief_version
  on public.bookings for each row execute function private.guard_booking_production();

create index bookings_pending_start_idx on public.bookings (scheduled_start, id)
  where status = 'pending';

create or replace function public.frameroom_update_booking_schedule() returns void
language plpgsql security definer set search_path = '' as $$
declare
  checked_at timestamptz := statement_timestamp();
  expired record;
begin
  if auth.uid() is not null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  for expired in
    select id, status from public.bookings
    where (status = 'pending' and scheduled_start <= checked_at)
       or (status = 'confirmed' and scheduled_end <= checked_at - interval '24 hours')
    order by scheduled_end, id limit 100 for update skip locked
  loop
    delete from public.schedule_entries where booking_id = expired.id;
    update public.shoot_rooms set status = 'closed' where booking_id = expired.id;
    update public.bookings set status = 'cancelled', version = version + 1 where id = expired.id;
    insert into private.booking_events(booking_id, event, details)
      values (expired.id, 'auto_cancelled', jsonb_build_object('reason',
        case when expired.status = 'pending' then 'booking_not_confirmed' else 'shoot_not_confirmed' end));
    insert into public.room_messages(room_id, text, type)
      select id, 'cancelled', 'system' from public.shoot_rooms where booking_id = expired.id;
  end loop;

  update public.booking_cancellations c set status = 'expired', decided_at = checked_at
    from public.bookings b where b.id = c.booking_id and c.status = 'proposed'
    and b.scheduled_start <= checked_at;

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
      ('previewDueSoon', b.scheduled_end + (b.service_snapshot->>'previewDays')::int * interval '24 hours', 'provider', b.status = 'in_progress' and b.gallery_status = 'draft'),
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
