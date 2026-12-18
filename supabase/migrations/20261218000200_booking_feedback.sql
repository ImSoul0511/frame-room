-- Keep the existing trigger and its delivery and rescheduling notices.
create or replace function private.notify_booking_status() returns trigger
language plpgsql security definer set search_path = '' as $$
declare kind text;
begin
  if tg_op = 'INSERT' then
    kind := 'newBooking';
  elsif new.status is distinct from old.status then
    kind := case new.status
      when 'confirmed' then 'bookingConfirmed'
      when 'rejected' then 'bookingRejected'
      when 'cancelled' then 'bookingCancelled'
      when 'delivered' then 'retouchedPhotosDelivered'
      when 'completed' then 'bookingCompleted'
    end;
  elsif new.status in ('confirmed','in_progress') and
    (new.scheduled_start,new.scheduled_end) is distinct from (old.scheduled_start,old.scheduled_end) then
    kind := 'shootTimeChanged';
  end if;
  if kind is not null then
    perform private.notify_booking_parties(new.id,kind,auth.uid());
  end if;
  return new;
end;
$$;

-- Defend against inconsistent imported booking states too.
create function private.guard_submission_start() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status in ('proofing','delivered') and old.status is distinct from new.status
     and new.scheduled_start > clock_timestamp() then
    raise exception 'submission_too_early' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger guard_submission_start before update of status on public.bookings
  for each row execute function private.guard_submission_start();
