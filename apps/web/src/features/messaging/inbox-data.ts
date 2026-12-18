import type { QueryClient } from '@tanstack/react-query';
import { useApi } from '../../lib/hooks';
import type { Conversation } from './types';

export type InboxSelection = {
  id?: string;
  kind?: 'client' | 'project' | 'studio_team' | 'project_group';
  tab?: 'personal' | 'studio' | 'work';
  showWorkList?: boolean;
};
export const conversationKind = (conversation: Conversation) =>
  conversation.bookingId ? 'project' : (conversation.kind ?? 'client');

export function conversationTab(conversation: Conversation): NonNullable<InboxSelection['tab']> {
  if (conversationKind(conversation) !== 'client') return 'work';
  return conversation.canReplyAsStudio ? 'studio' : 'personal';
}

export const inboxUrl = ({ id, kind, tab, showWorkList }: InboxSelection = {}) =>
  id
    ? `/messages?${kind === 'project' ? 'room' : 'conversation'}=${encodeURIComponent(id)}`
    : tab === 'work' || kind === 'project' || kind === 'studio_team' || kind === 'project_group'
      ? `/messages?tab=team${showWorkList ? '&view=list' : ''}`
      : tab === 'studio'
        ? '/messages?tab=studio'
        : '/messages';

export const projectMessagesUrl = (projectId: string, studioId?: string, bookingId?: string) =>
  (studioId
    ? `/studio/${studioId}?tab=messages&project=${projectId}`
    : `/messages?project=${projectId}`) + (bookingId ? '&booking=' + bookingId : '');

export function useInboxConversations(path: string, enabled = true) {
  const refreshInterval = 15_000;
  return useApi<Conversation[]>(path, enabled, refreshInterval, refreshInterval);
}

export function useTeamConversations(enabled = true) {
  return useInboxConversations('/v1/team-conversations', enabled);
}

const activityPath = '/v1/me/message-activity';
export function useMessageActivity(enabled: boolean) {
  return useApi<{ id: string; latestIncomingMessageId: string }[]>(
    activityPath,
    enabled,
    60000,
    15000,
  );
}

export function refreshInbox(
  client: QueryClient,
  userId: string,
  scope?: 'direct' | 'project' | 'team',
) {
  return client.invalidateQueries({
    predicate: ({ queryKey: [kind, user, path] }) =>
      kind === 'api' &&
      user === userId &&
      typeof path === 'string' &&
      [
        !scope && activityPath,
        (!scope || scope === 'direct') && '/v1/conversations',
        (!scope || scope === 'project') && '/v1/project-conversations',
        (!scope || scope === 'team') && '/v1/team-conversations',
      ].includes(path.split('?')[0]),
  });
}

export function useInbox(enabled: boolean, selection: InboxSelection = {}) {
  const direct = useInboxConversations('/v1/conversations?scope=direct', enabled);
  const projects = useInboxConversations('/v1/project-conversations', enabled);
  const teams = useInboxConversations('/v1/team-conversations', enabled);
  const selected = useInboxConversations(
    `/v1/project-conversations?room=${selection.id}`,
    enabled && Boolean(selection.id && selection.kind === 'project'),
  );
  const lookupDirect = Boolean(
    selection.id &&
    selection.kind !== 'project' &&
    direct.isSuccess &&
    !direct.data?.some((thread) => thread.id === selection.id) &&
    teams.isSuccess &&
    !teams.data?.some((thread) => thread.id === selection.id),
  );
  const selectedDirect = useInboxConversations(
    `/v1/conversations?scope=direct&id=${selection.id}`,
    enabled && lookupDirect,
  );
  const queries = [
    ...(lookupDirect ? [selectedDirect] : []),
    direct,
    projects,
    teams,
    ...(selection.kind === 'project' && selection.id ? [selected] : []),
  ];
  const data = Array.from(
    new Map(
      queries.flatMap((query) => query.data ?? []).map((entry) => [entry.id, entry]),
    ).values(),
  );
  return {
    data,
    isPending: queries.some((query) => query.isPending),
    error: queries.find((query) => query.error)?.error ?? null,
    refetch: () => Promise.all(queries.map((query) => query.refetch())),
  };
}

export function openChat(selection: InboxSelection) {
  window.dispatchEvent(new CustomEvent('frameroom:open-chat', { detail: selection }));
}

export function openDirectChat(id: string) {
  openChat({ id, kind: 'client' });
}
