create index idx_notifications_unread_recipient
  on public.notifications (recipient_id, created_at desc, id desc)
  where read_at is null;
