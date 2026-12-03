alter table public.conversations
  add column kind text not null default 'client',
  alter column client_id drop not null,
  add constraint chk_conversation_kind check (
    (kind = 'client' and client_id is not null)
    or (kind = 'studio_team' and client_id is null and studio_id is not null and photographer_id is null)
  );

create or replace function private.can_read_conversation(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations c where c.id = cid and (
      (c.kind = 'client' and
        (c.client_id = auth.uid() or private.owns_provider(c.photographer_id, c.studio_id)))
      or (c.kind = 'studio_team' and exists (
        select 1 from public.studio_members m join public.studios s on s.id = m.studio_id
        where m.studio_id = c.studio_id and m.user_id = auth.uid() and s.deleted_at is null
      ))
    )
  );
$$;

-- Internal groups have no client, so the existing pair-linking triggers never match bookings.
-- The existing unique pair constraint permits one shared internal group per studio.
