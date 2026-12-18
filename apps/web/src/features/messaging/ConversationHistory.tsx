import { RequestError } from '../../lib/api';
import { PhotoViewer } from '../../components/PhotoViewer';
import { useLayoutEffect, useRef, useState } from 'react';
import { Action, QueryState } from '../../components/ui';
import { useStrings } from '../../lib/i18n';
import { MessageBubble } from './MessageBubble';
import type { Message } from './types';

type HistoryQuery = {
  isPending: boolean;
  error: Error | null;
  refetch: () => unknown;
  dataUpdatedAt: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
};

export function ConversationHistory({
  query,
  items,
  pendingMessage,
  pendingImage,
  pendingStatus,
  userId,
  currentUserName,
  peerName,
  providerName,
  providerAvatarPath,
  isClient,
  onLoadEarlier,
}: {
  query: HistoryQuery;
  items: Message[];
  pendingMessage: Message | null;
  pendingImage?: File;
  pendingStatus: string;
  userId: string;
  currentUserName: string;
  peerName: string;
  providerName: string;
  providerAvatarPath?: string | null;
  isClient: boolean;
  onLoadEarlier: () => void;
}) {
  const t = useStrings();
  const historyRef = useRef<HTMLDivElement>(null);
  const [viewer, setViewer] = useState<{
    photos: { url: string; caption: string }[];
    index: number;
  }>();
  const open = (src: string) => {
    // Limit navigation to the authenticated blobs already loaded in this thread.
    const photos = Array.from(
      historyRef.current?.querySelectorAll<HTMLImageElement>(
        '.messenger-image:has(.inline-image-open) > img',
      ) ?? [],
      (img) => ({ url: img.src, caption: img.alt }),
    );
    const index = photos.findIndex((photo) => photo.url === src);
    if (index >= 0) setViewer({ photos, index });
  };
  const previousScroll = useRef<{ height: number; top: number } | null>(null);
  const followLatest = useRef(true);
  const hasPendingMessage = Boolean(pendingMessage);
  useLayoutEffect(() => {
    const history = historyRef.current;
    if (!history) return;
    // Keep the last message above the composer when the input expands.
    const observer = new ResizeObserver(() => {
      if (followLatest.current && !previousScroll.current) history.scrollTop = history.scrollHeight;
    });
    observer.observe(history);
    return () => observer.disconnect();
  }, []);

  const loadEarlier = () => {
    const history = historyRef.current;
    if (history) previousScroll.current = { height: history.scrollHeight, top: history.scrollTop };
    onLoadEarlier();
  };

  useLayoutEffect(() => {
    const history = historyRef.current;
    if (!history || query.isPending || query.isFetchingNextPage) return;
    if (query.error) {
      previousScroll.current = null;
      return;
    }
    const previous = previousScroll.current;
    if (previous) {
      history.scrollTop = previous.top + history.scrollHeight - previous.height;
    } else if (followLatest.current || hasPendingMessage) {
      history.scrollTop = history.scrollHeight;
    }
    previousScroll.current = null;
  }, [
    items.length,
    query.dataUpdatedAt,
    query.error,
    query.isFetchingNextPage,
    query.isPending,
    hasPendingMessage,
    pendingMessage?.id,
  ]);

  if (query.error instanceof RequestError && [401, 403, 404].includes(query.error.status))
    return <QueryState query={query} />;
  return (
    <div
      ref={historyRef}
      className="messenger-history"
      role="log"
      aria-live="polite"
      aria-relevant="additions"
      onLoadCapture={(event) => {
        if (
          !(event.target instanceof HTMLImageElement) ||
          !event.target.closest('.messenger-image')
        )
          return;
        const history = event.currentTarget;
        if (followLatest.current) history.scrollTop = history.scrollHeight;
      }}
      onScroll={(event) => {
        const history = event.currentTarget;
        followLatest.current =
          history.scrollHeight - history.scrollTop - history.clientHeight < 100;
      }}
    >
      {viewer && !query.error && (
        <PhotoViewer
          zoomable
          photos={viewer.photos}
          index={viewer.index}
          onChange={(index) => setViewer({ ...viewer, index })}
          onClose={() => setViewer(undefined)}
        />
      )}
      {query.hasNextPage ? (
        <Action secondary pending={query.isFetchingNextPage} onClick={loadEarlier}>
          {t.discovery.loadEarlierMessages}
        </Action>
      ) : null}
      {query.error || (query.isPending && !items.length && !pendingMessage) ? (
        <QueryState query={query} />
      ) : null}
      {items.length === 0 && !query.isPending && !query.error && !pendingMessage ? (
        <p className="messenger-empty-history">{t.messaging.emptyConversation}</p>
      ) : null}
      {items.map((message) => {
        const providerUpdate =
          message.type === 'system' && message.bookingId && message.text !== 'booking_requested';
        return (
          <MessageBubble
            key={message.id}
            onOpen={open}
            message={message}
            avatarPath={providerUpdate ? providerAvatarPath : message.senderAvatarPath}
            isOwn={
              message.senderStudioId || providerUpdate ? !isClient : message.senderId === userId
            }
            name={
              providerUpdate
                ? providerName
                : (message.senderName ?? (message.senderId === userId ? currentUserName : peerName))
            }
          />
        );
      })}
      {pendingMessage ? (
        <MessageBubble
          key={pendingMessage.id}
          message={pendingMessage}
          avatarPath={pendingMessage.senderAvatarPath}
          isOwn
          name={pendingMessage.senderName ?? currentUserName}
          pendingStatus={pendingStatus}
          pendingImage={pendingImage}
        />
      ) : null}
    </div>
  );
}
