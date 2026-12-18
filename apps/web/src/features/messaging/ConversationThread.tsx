import { BackControl } from '../../components/BackControl';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import type { PrivateQuote } from '@frameroom/shared';
import { UserAvatar } from '../../components/UserAvatar';
import { api, isUnauthorized, post, upload } from '../../lib/api';
import { readMessageDraft, writeTabDraft } from '../../lib/tab-draft';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { isOptimisticId } from '../../lib/optimistic-cache';
import { ConversationActions } from './ConversationActions';
import { ConversationHistory } from './ConversationHistory';
import { MessageComposer } from './MessageComposer';
import { ServiceAttachment } from './ServiceAttachment';
import { markInboxItemSeen, useMessageReadState } from './readState';
import { mergeMessage } from './message-history';
import { refreshInbox } from './inbox-data';
import { MessagingConnection } from './MessagingRealtime';
import type { Conversation, Message, Messages } from './types';

type Draft = { submissionId: string; text: string; storagePath: string | null; image?: File };

type Outgoing = { draft: Draft; sending: boolean } | null;

export function ConversationThread({
  conversation,
  userId,
  currentUserName,
  currentUserAvatarPath,
  onBack,
}: {
  conversation: Conversation;
  userId: string;
  currentUserName: string;
  currentUserAvatarPath?: string | null;
  onBack?: () => void;
}) {
  const t = useStrings();
  const { studioId } = useParams();
  const client = useQueryClient();
  const id = conversation.id;
  const isRoom = Boolean(conversation.bookingId);
  const isTeam = conversation.kind === 'studio_team' || conversation.kind === 'project_group';
  const [showActions, setShowActions] = useState(false);
  const [sentBookingId, setSentBookingId] = useState<string>();
  const actionsButton = useRef<HTMLButtonElement>(null);
  const actionsWereOpen = useRef(false);
  useEffect(() => {
    // Restore focus only after React has removed the modal dialog.
    if (actionsWereOpen.current && !showActions) actionsButton.current?.focus();
    actionsWereOpen.current = showActions;
  }, [showActions]);
  const quotePath = `/v1/conversations/${id}/quotes`;
  const quoteRefreshInterval = 10_000;
  const quotes = useApi<PrivateQuote[]>(
    quotePath,
    !isRoom && !isTeam,
    quoteRefreshInterval,
    quoteRefreshInterval,
  );
  const queryKey = ['conversation', userId, isRoom ? 'room' : 'direct', id];
  const draftKey = useMemo(() => ['message-draft', userId, id], [userId, id]);
  const connected = useContext(MessagingConnection);
  const seen = useMessageReadState(userId);
  const emptyDraft = (): Draft => ({
    submissionId: crypto.randomUUID(),
    text: '',
    storagePath: null,
  });
  const { data: initialDraft } = useQuery({
    queryKey: draftKey,
    queryFn: emptyDraft,
    initialData: (): Draft => readMessageDraft(draftKey) ?? emptyDraft(),
    enabled: false,
    notifyOnChangeProps: [],
  });
  // Keep the draft cached between chat views, but update the controlled input
  // synchronously so React doesn't restore its previous value during IME edits.
  const subscribeToDraft = useCallback(
    (onChange: () => void) => {
      const cache = client.getQueryCache();
      const query = cache.find({ queryKey: draftKey, exact: true });
      return cache.subscribe((event) => {
        if (event.type === 'updated' && event.query === query) onChange();
      });
    },
    [client, draftKey],
  );
  const draft = useSyncExternalStore(
    subscribeToDraft,
    () => client.getQueryData<typeof initialDraft>(draftKey) ?? initialDraft,
  );
  const { text, storagePath: attachment, submissionId, image } = draft;
  const serviceLink = text.match(/\n(\/services\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i);
  const visibleText = serviceLink ? text.slice(0, serviceLink.index) : text;
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    const ok = writeTabDraft(
      JSON.stringify(draftKey),
      text || attachment ? { submissionId, text, storagePath: attachment } : undefined,
    );
    queueMicrotask(() => setSaveFailed(!ok));
  }, [draftKey, submissionId, text, attachment]);
  const updateDraft = (change: Partial<typeof draft>) => {
    client.setQueryData(draftKey, (previous: typeof draft | undefined) => ({
      ...(previous ?? emptyDraft()),
      ...change,
      submissionId: crypto.randomUUID(),
    }));
  };
  const path = `/v1/${isRoom ? 'shoot-rooms' : 'conversations'}/${id}/messages`;
  const messageRefreshInterval = connected ? 30_000 : 5_000;
  const messages = useInfiniteQuery({
    queryKey,
    staleTime: messageRefreshInterval,
    gcTime: 15 * 60_000,
    initialPageParam: '',
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams();
      if (!isRoom) params.set('scope', 'direct');
      if (pageParam) params.set('before', pageParam);
      return api<Messages>(`${path}?${params}`, { signal });
    },
    getNextPageParam: (page) => page.before ?? undefined,
    refetchInterval: (query) =>
      isUnauthorized(query.state.error) ? false : messageRefreshInterval,
  });

  const refresh = () => {
    void refreshInbox(client, userId);
    void client.invalidateQueries({ queryKey });
  };
  const sendMessage = async (input: Omit<Draft, 'image'>) => {
    const payload = isRoom ? { text: input.text, storagePath: input.storagePath } : input;
    const saved = await post<Message>(path, payload, input.submissionId);
    const message = conversation.canReplyAsStudio
      ? {
          ...saved,
          senderStudioId: conversation.studioId,
          senderName: conversation.providerName,
          senderAvatarPath: conversation.providerAvatarPath,
        }
      : saved;
    if (!message.id || !client.getQueryData(queryKey)) {
      refresh();
      return;
    }
    // A concurrent inbound fetch may have started before this write committed.
    const syncing = client.isFetching({ queryKey, exact: true }) > 0;
    if (syncing) await client.cancelQueries({ queryKey, exact: true });
    client.setQueryData<InfiniteData<Messages, string>>(queryKey, (history) =>
      mergeMessage(history, message),
    );
    if (syncing) void client.invalidateQueries({ queryKey, exact: true });
    void refreshInbox(client, userId, isRoom ? 'project' : isTeam ? 'team' : 'direct');
  };

  // Sending and editing are independent. Keep the original key across retries and chat views.
  const outboxKey = useMemo(() => ['message-outbox', userId, id], [userId, id]);
  const { data: outgoing } = useQuery<Outgoing>({
    queryKey: outboxKey,
    enabled: false,
    initialData: () => {
      const saved = readMessageDraft(outboxKey);
      return saved ? { draft: saved, sending: false } : null;
    },
  });
  const clearOutgoing = useCallback(
    (submissionId: string) => {
      if (client.getQueryData<Outgoing>(outboxKey)?.draft.submissionId !== submissionId) return;
      writeTabDraft(JSON.stringify(outboxKey), undefined);
      client.setQueryData(outboxKey, null);
    },
    [client, outboxKey],
  );
  const send = useTask(
    async ({ submissionId, text, storagePath }: Draft) => {
      await sendMessage({ submissionId, text, storagePath });
      clearOutgoing(submissionId);
    },
    {
      onError: (_, input) => {
        client.setQueryData<Outgoing>(outboxKey, (current) =>
          current?.draft.submissionId === input.submissionId
            ? { draft: input, sending: false }
            : current,
        );
      },
    },
  );
  const submit = (input: Draft, retry = false) => {
    const current = client.getQueryData<Outgoing>(outboxKey);
    if (
      current?.sending ||
      (current && !retry) ||
      (retry && current?.draft.submissionId !== input.submissionId)
    )
      return;
    const { submissionId, text, storagePath } = input;
    if (!writeTabDraft(JSON.stringify(outboxKey), { submissionId, text, storagePath }))
      setSaveFailed(true);
    client.setQueryData<Outgoing>(outboxKey, (): Outgoing => ({ draft: input, sending: true }));
    if (!retry) {
      writeTabDraft(JSON.stringify(draftKey), undefined);
      client.setQueryData(draftKey, emptyDraft());
    }
    send.mutate(input);
  };
  const uploadController = useRef<AbortController | null>(null);
  useEffect(() => () => uploadController.current?.abort(), []);
  const file = useTask(async (image: File) => {
    const controller = new AbortController();
    uploadController.current = controller;
    try {
      const result = await upload(
        image,
        isRoom ? 'room-files' : 'conversation-files',
        id,
        undefined,
        { signal: controller.signal },
      );
      if (!controller.signal.aborted) updateDraft({ storagePath: result.storagePath, image });
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      if (uploadController.current === controller) uploadController.current = null;
    }
  });
  const isClient = conversation.clientId === userId;
  const latestQuote = quotes.data?.[0];
  const hasQuote =
    isClient && latestQuote && !latestQuote.bookingId && !isOptimisticId(latestQuote.id);
  const quoteKey = `quote:${id}`;
  const markQuoteSeen = useCallback(
    (quoteId: string) => markInboxItemSeen(userId, quoteKey, quoteId),
    [userId, quoteKey],
  );
  const actionsLabel = hasQuote
    ? t.messaging.quoteAvailable
    : isClient
      ? t.workspaceUi.bookQuote
      : t.messaging.providerActions;
  const peerName = isTeam
    ? (conversation.title ?? conversation.providerName)
    : isClient
      ? conversation.providerName
      : conversation.clientName;
  const peerAvatarPath =
    isClient || isTeam ? conversation.providerAvatarPath : conversation.clientAvatarPath;
  const provider = conversation.studioId
    ? `studio/${conversation.studioId}`
    : `photographer/${conversation.photographerId}`;
  const items =
    messages.data?.pages
      .flatMap((page) =>
        isRoom ? page.items.map((message) => ({ ...message, bookingId: null })) : page.items,
      )
      .reverse() ?? [];
  const latestIncoming = conversation.latestIncomingMessageId;
  const latestIsLoaded = Boolean(
    latestIncoming && items.some((item) => item.id === latestIncoming),
  );
  useEffect(() => {
    const mark = () => {
      if (document.visibilityState === 'visible' && latestIncoming && latestIsLoaded)
        markInboxItemSeen(userId, id, latestIncoming);
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [id, latestIncoming, latestIsLoaded, userId]);
  const confirmedId =
    outgoing &&
    items.some(
      (message) =>
        message.senderId === userId && message.submissionId === outgoing.draft.submissionId,
    )
      ? outgoing.draft.submissionId
      : undefined;
  useEffect(() => {
    if (confirmedId) clearOutgoing(confirmedId);
  }, [confirmedId, clearOutgoing]);
  const pendingDraft = confirmedId ? null : outgoing?.draft;
  const pendingMessage: Message | null = pendingDraft
    ? {
        id: pendingDraft.submissionId,
        senderId: userId,
        senderName: conversation.canReplyAsStudio ? conversation.providerName : currentUserName,
        senderAvatarPath: conversation.canReplyAsStudio
          ? conversation.providerAvatarPath
          : currentUserAvatarPath,
        bookingId: null,
        text: pendingDraft.text,
        type: pendingDraft.storagePath ? 'image' : 'text',
        createdAt: new Date().toISOString(),
        storagePath: pendingDraft.storagePath,
        submissionId: pendingDraft.submissionId,
      }
    : null;
  return (
    <section className="messenger-thread" aria-label={`${t.workspaceUi.messages}: ${peerName}`}>
      <header className="messenger-thread-header">
        {onBack && (
          <BackControl
            iconOnly
            className="messenger-back"
            onClick={onBack}
            label={t.messaging.backToConversations}
          />
        )}
        <UserAvatar
          name={peerName}
          avatarPath={peerAvatarPath}
          className="messenger-avatar messenger-avatar-large"
        />
        <div className="messenger-thread-heading">
          <h2>{conversation.projectTitle ?? peerName}</h2>
          {conversation.canReplyAsStudio && <small>{conversation.providerName}</small>}
          {isTeam ? (
            <small>
              {conversation.kind === 'project_group'
                ? `${t.workspaceUi.projectGroup} · ${conversation.studioName ?? t.messaging.personal}`
                : t.messaging.teamAudience}
            </small>
          ) : isRoom ? (
            <small>{t.messaging.projectAudience}</small>
          ) : null}
          {studioId && conversation.bookingId && (
            <Link to={`/studio/${studioId}/bookings/${conversation.bookingId}`}>
              {t.messaging.viewBooking}
            </Link>
          )}
          {!isRoom && !isTeam && isClient ? (
            <Link className="messenger-profile-link" to={`/providers/${provider}`}>
              {t.discovery.viewProfile}
            </Link>
          ) : null}
        </div>
        <span className={`messenger-connection ${connected ? 'is-connected' : ''}`} role="status">
          <span aria-hidden="true" />
          {connected ? t.messaging.liveUpdates : t.discovery.messageUpdatesDelayed}
        </span>
      </header>
      <ConversationHistory
        query={messages}
        items={items}
        pendingMessage={pendingMessage}
        pendingImage={pendingDraft?.image}
        pendingStatus={outgoing?.sending ? t.messaging.sending : t.messaging.sendFailed}
        userId={userId}
        currentUserName={currentUserName}
        peerName={peerName}
        providerName={conversation.providerName}
        providerAvatarPath={conversation.providerAvatarPath}
        isClient={isClient}
        onLoadEarlier={() => void messages.fetchNextPage()}
      />

      {sentBookingId && (
        <p className="messenger-booking-confirmation" role="status">
          {t.messaging.bookingSent}{' '}
          <Link to={`${studioId ? '/studio/' + studioId : ''}/bookings/${sentBookingId}`}>
            {t.messaging.viewBooking}
          </Link>
        </p>
      )}
      {conversation.roomStatus === 'closed' ? (
        <p className="inbox-room-closed">{t.booking.closed}</p>
      ) : (
        <MessageComposer
          senderLabel={
            conversation.canReplyAsStudio
              ? t.messaging.replyingAsStudio.replace('{studio}', () => conversation.providerName)
              : undefined
          }
          text={visibleText}
          packagePreview={
            serviceLink ? <ServiceAttachment path={serviceLink[1]} draft /> : undefined
          }
          onRemovePackage={serviceLink ? () => updateDraft({ text: visibleText }) : undefined}
          attachment={attachment}
          image={file.isPending || file.isError ? file.variables : image}
          isSending={Boolean(outgoing?.sending)}
          failedSend={
            pendingDraft && !outgoing?.sending
              ? {
                  retry: () => submit(pendingDraft, true),
                  discard: () => clearOutgoing(pendingDraft.submissionId),
                }
              : undefined
          }
          isUploading={file.isPending}
          error={pendingDraft && !outgoing?.sending ? send.error : null}
          uploadError={file.error}
          quickAction={
            !isRoom &&
            !isTeam && (
              <button
                ref={actionsButton}
                className="messenger-quick-action"
                type="button"
                aria-label={actionsLabel}
                aria-haspopup="dialog"
                title={actionsLabel}
                onClick={() => setShowActions(true)}
              >
                <span aria-hidden="true">+</span>
                {hasQuote && seen[quoteKey] !== latestQuote.id && (
                  <span className="messenger-quote-dot" aria-hidden="true" />
                )}
              </button>
            )
          }
          onTextChange={(value) =>
            updateDraft({ text: value + (serviceLink ? `\n${serviceLink[1]}` : '') })
          }
          onRemoveAttachment={() => {
            uploadController.current?.abort();
            file.reset();
            updateDraft({ storagePath: null, image: undefined });
          }}
          onFile={(image) => {
            updateDraft({ storagePath: null, image: undefined });
            file.mutate(image);
          }}
          onRetryUpload={() => {
            if (file.variables) file.mutate(file.variables);
          }}
          onSubmit={() => {
            if (!outgoing && !file.isPending && !file.isError && (text.trim() || attachment))
              submit(draft);
          }}
        />
      )}
      {saveFailed && <small role="alert">{t.site.draftError}</small>}
      {showActions && (
        <ConversationActions
          conversation={conversation}
          isClient={isClient}
          quotes={quotes}
          onClose={() => setShowActions(false)}
          onRecommend={(text, submissionId) =>
            sendMessage({ text, storagePath: null, submissionId })
          }
          onViewQuote={markQuoteSeen}
          onBooked={(booking) => {
            setSentBookingId(booking.id);
            setShowActions(false);
            void quotes.refetch();
            refresh();
          }}
        />
      )}
    </section>
  );
}
