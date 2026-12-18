import { createContext, useEffect, useState, type ReactNode } from 'react';
import type { Messages } from './types';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { supabase } from '../../lib/api';
import { refreshInbox } from './inbox-data';

export const MessagingConnection = createContext(false);

export function MessagingRealtime({ userId, children }: { userId?: string; children: ReactNode }) {
  const client = useQueryClient();
  const [connectedUser, setConnectedUser] = useState<string>();

  useEffect(() => {
    const realtime = supabase;
    if (!realtime || !userId) return;
    let active = true;
    let channel: ReturnType<typeof realtime.channel> | undefined;
    // Subscribing after mount lets React finish its setup/cleanup cycle before opening a socket.
    const connect = window.setTimeout(() => {
      channel = realtime
        .channel(`messaging:${userId}:${crypto.randomUUID()}`)
        .on(
          'postgres_changes',
          { schema: 'public', table: 'room_messages', event: 'INSERT' },
          ({ new: message }) => {
            if (!active) return;
            const roomId = message.room_id;
            const conversationId = message.conversation_id;
            const key = [
              'conversation',
              userId,
              roomId ? 'room' : 'direct',
              roomId ?? conversationId,
            ];
            const history = client.getQueryData<InfiniteData<Messages>>(key);
            if (history?.pages.some((page) => page.items.some((item) => item.id === message.id)))
              return;
            const outbox = client.getQueryData<{
              draft: { submissionId: string };
              sending: boolean;
            } | null>(['message-outbox', userId, roomId ?? conversationId]);
            if (
              message.sender_id === userId &&
              outbox?.sending &&
              message.submission_id === outbox.draft.submissionId
            )
              return;
            void refreshInbox(client, userId);
            void client.invalidateQueries({
              queryKey: key,
              exact: true,
            });
            if (message.type === 'system' && message.text === 'booking_requested')
              void client.invalidateQueries({
                queryKey: ['api', userId, `/v1/conversations/${conversationId}/quotes`],
              });
          },
        )
        .subscribe((status) => {
          if (!active) return;
          setConnectedUser(status === 'SUBSCRIBED' ? userId : undefined);
          if (status === 'SUBSCRIBED') {
            void refreshInbox(client, userId);
            void client.invalidateQueries({ queryKey: ['conversation', userId] });
          }
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(connect);
      if (channel) void realtime.removeChannel(channel);
    };
  }, [client, userId]);

  return (
    <MessagingConnection.Provider value={Boolean(userId && connectedUser === userId)}>
      {children}
    </MessagingConnection.Provider>
  );
}
