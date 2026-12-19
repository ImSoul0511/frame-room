-- Reuse the existing guard and roles. Only an administrator resolving a reported
-- booking may end it after the agreed start. No new tables or booking states.
create or replace function private.guard_booking_production() returns trigger
language plpgsql set search_path = '' as $$
declare checked_at timestamptz := clock_timestamp();
begin
  if old.scheduled_start <= checked_at then
    if (new.scheduled_start, new.scheduled_end, new.quantity, new.agreed_brief_version)
         is distinct from
       (old.scheduled_start, old.scheduled_end, old.quantity, old.agreed_brief_version)
      or (old.status = 'pending' and new.status in ('confirmed', 'rejected'))
      or (new.status = 'cancelled' and old.status <> 'cancelled' and auth.uid() is not null
          and not (private.is_admin() and old.status in ('confirmed','in_progress','proofing'))) then
      raise exception 'booking_started' using errcode = '23514';
    end if;
  end if;
  if old.status='confirmed' and new.status='in_progress' and old.scheduled_start > checked_at then
    raise exception 'submission_too_early' using errcode='23514';
  end if;
  if new.status='confirmed' and new.studio_id is not null and exists (
    select 1 from public.photographers p where p.user_id=new.client_id
      and (p.id=new.assigned_photographer_id or exists (
        select 1 from public.booking_team t where t.booking_id=new.id and t.photographer_id=p.id
      ))
  ) then raise exception 'invalid_assignment' using errcode='23514'; end if;
  return new;
end;
$$;

-- Existing bookings keep the client role even if team membership changes.
create or replace function private.provider_side(bid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bookings b where b.id = bid and b.client_id <> auth.uid() and (
      private.owns_provider(b.photographer_id,b.studio_id)
      or (b.status in ('confirmed','in_progress','proofing','delivered','completed') and exists (
        select 1 from public.studio_members m join public.photographers p on p.user_id=m.user_id
        join public.studios s on s.id=m.studio_id and s.deleted_at is null
        join public.booking_team t on t.booking_id=b.id and t.photographer_id=p.id
        where m.studio_id=b.studio_id and p.user_id=auth.uid()
      ))
    )
  );
$$;
