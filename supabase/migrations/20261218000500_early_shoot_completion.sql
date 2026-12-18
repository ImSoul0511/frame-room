-- Allow a provider to confirm a completed shoot after its agreed start,
-- without changing its schedule or extending the existing confirmation window.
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
    and (old.scheduled_start > checked_at or old.scheduled_end + interval '24 hours' <= checked_at) then
    raise exception 'shoot_confirmation_closed' using errcode = '23514';
  end if;
  return new;
end;
$$;
