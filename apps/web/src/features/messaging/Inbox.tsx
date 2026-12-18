import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { CreativeProject } from '@frameroom/shared';
import type { Conversation } from './types';
import type { Studio } from '../../lib/types';
import { QueryState, Select } from '../../components/ui';
import { UserAvatar } from '../../components/UserAvatar';
import { useAuth } from '../../lib/auth';
import { useApi } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { dateTime } from '../../lib/api';
import { useMessageReadState } from './readState';
import {
  conversationKind,
  conversationTab,
  inboxUrl,
  useInboxConversations,
  type InboxSelection,
  type useInbox,
} from './inbox-data';
import { AssistantAvatar, AssistantThread } from '../assistant/AssistantThread';
import './messaging.css';

const Thread = lazy(() =>
  import('./ConversationThread').then(({ ConversationThread }) => ({
    default: ConversationThread,
  })),
);

export function Inbox({
  list,
  selection,
  onSelect,
  onOpenProject,
  compact = false,
}: {
  list: ReturnType<typeof useInbox>;
  selection: InboxSelection;
  onSelect: (selection: InboxSelection, options?: { replace: boolean }) => void;
  onOpenProject?: () => void;
  compact?: boolean;
}) {
  const t = useStrings();
  const { session, profile } = useAuth();
  const seen = useMessageReadState(session?.user.id);
  const active = list.data.find((item) => item.id === selection.id);
  const activeKind = active ? conversationKind(active) : selection.kind;
  const requestedTab = active
    ? conversationTab(active)
    : activeKind === 'studio_team' || activeKind === 'project_group' || activeKind === 'project'
      ? 'work'
      : (selection.tab ?? 'personal');
  const showStudioTab = Boolean(profile?.roles.includes('studio_manager'));
  const tab = requestedTab === 'studio' && !showStudioTab ? 'personal' : requestedTab;
  const work = tab === 'work';
  const [studioFilter, setStudioFilter] = useState('');
  const [search, setSearch] = useState('');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const showingAssistant = tab === 'personal' && assistantOpen && !active;
  const studios = useApi<Studio[]>(
    '/v1/me/studios',
    Boolean(session && tab === 'studio'),
    undefined,
    30_000,
  );
  const managed = (studios.data ?? []).filter((s) => s.role === 'manager');
  const scoped = useInboxConversations(
    `/v1/conversations?scope=direct&studio=${studioFilter}`,
    Boolean(session && tab === 'studio' && studioFilter),
  );
  const entries = (tab === 'studio' && studioFilter ? (scoped.data ?? []) : list.data).filter(
    (item) =>
      conversationTab(item) === tab &&
      (tab !== 'studio' || !studioFilter || item.studioId === studioFilter) &&
      (!search.trim() ||
        [item.title, item.projectTitle, item.providerName, item.clientName, item.studioName].some(
          (value) => value?.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
        )),
  );
  const rows: { conversation: Conversation | null; messageAt: number }[] = entries.map((item) => ({
    conversation: item,
    messageAt: Date.parse(item.latestMessageAt ?? '') || 0,
  }));
  rows.sort((a, b) => b.messageAt - a.messageAt);
  if (tab === 'personal') rows.unshift({ conversation: null, messageAt: 0 });
  const unreadTabs = new Set(
    list.data
      .filter(
        (item) => item.latestIncomingMessageId && seen[item.id] !== item.latestIncomingMessageId,
      )
      .map(conversationTab),
  );
  const tabs = {
    personal: t.messaging.personal,
    studio: t.messaging.studioInbox,
    work: t.messaging.workGroups,
  };
  const emptyMessages = {
    personal: t.messaging.noDirect,
    studio: t.messaging.noStudioConversations,
    work: t.messaging.noWorkGroups,
  };
  const projects = useApi<Pick<CreativeProject, 'id' | 'title'>[]>(
    '/v1/creative-projects',
    Boolean(session && work),
    undefined,
    30_000,
  );
  const projectsWithRooms = new Set(list.data.map((item) => item.projectId));
  const workspaceLinks = work
    ? (projects.data ?? []).filter(
        (project) =>
          !projectsWithRooms.has(project.id) &&
          project.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
      )
    : [];
  const conversations = tab === 'studio' && studioFilter ? scoped : list;
  const isPending = conversations.isPending || (work && projects.isPending);
  const hasError = Boolean(conversations.error || (work && projects.error));
  const defaultTeamId =
    work &&
    !search.trim() &&
    !selection.id &&
    !selection.showWorkList &&
    !isPending &&
    !hasError &&
    workspaceLinks.length === 0 &&
    entries.length === 1 &&
    entries[0].kind === 'studio_team'
      ? entries[0].id
      : undefined;
  useEffect(() => {
    if (session && defaultTeamId) {
      onSelect({ id: defaultTeamId, kind: 'studio_team' }, { replace: true });
    }
  }, [session, defaultTeamId, onSelect]);
  if (!session) return null;
  return (
    <div
      className={`messenger-layout ${active || showingAssistant ? 'has-active-conversation' : ''} ${compact ? 'inbox-compact' : ''}`}
    >
      <aside className="messenger-sidebar">
        {!compact && (
          <header className="messenger-sidebar-header">
            <h2>{t.workspaceUi.messages}</h2>
          </header>
        )}
        <div className="inbox-filters" role="group" aria-label={t.messaging.conversations}>
          {(['personal', 'studio', 'work'] as const)
            .filter((option) => option !== 'studio' || showStudioTab)
            .map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={tab === option}
                onClick={() => {
                  setAssistantOpen(false);
                  onSelect({ tab: option });
                }}
              >
                {tabs[option]}
                {unreadTabs.has(option) && (
                  <span
                    className="message-unread-dot"
                    role="img"
                    aria-label={t.messaging.unreadMessages}
                  />
                )}
              </button>
            ))}
        </div>
        <div className="inbox-search">
          <input
            type="search"
            aria-label={t.explore.search}
            placeholder={t.explore.search}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        {tab === 'studio' && (managed.length > 1 || studioFilter) && (
          <div className="inbox-studio-filter">
            <Select
              label={t.nav.studio}
              hideLabel
              value={studioFilter}
              onChange={(id) => {
                setStudioFilter(id);
                onSelect({ tab: 'studio' });
              }}
            >
              <option value="">{t.workspaceUi.allStudios}</option>
              {managed.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
        )}
        <nav className="messenger-conversations" aria-label={t.messaging.conversations}>
          {conversations.error && <QueryState query={conversations} />}
          {work && projects.error && <QueryState query={projects} />}
          {isPending && !hasError && !rows.length && !workspaceLinks.length && (
            <QueryState query={conversations.isPending ? conversations : projects} />
          )}
          {!isPending &&
            !hasError &&
            !(compact && tab === 'personal') &&
            entries.length === 0 &&
            workspaceLinks.length === 0 && <p className="inbox-list-empty">{emptyMessages[tab]}</p>}
          {rows.map(({ conversation: entry }) => {
            if (!entry) {
              return (
                <button
                  key="assistant"
                  type="button"
                  className={`messenger-conversation assistant-list-row ${showingAssistant ? 'is-selected' : ''}`}
                  aria-current={showingAssistant ? 'page' : undefined}
                  onClick={() => {
                    setAssistantOpen(true);
                    onSelect({ tab });
                  }}
                >
                  <AssistantAvatar />
                  <span className="messenger-conversation-name">
                    {t.helpAssistant.title}
                    <small>{t.helpAssistant.subtitle}</small>
                  </span>
                </button>
              );
            }
            const isClient = entry.clientId === session.user.id;
            const peer =
              entry.kind === 'studio_team' || entry.kind === 'project_group'
                ? (entry.title ?? entry.providerName)
                : isClient
                  ? entry.providerName
                  : entry.clientName;
            const next: InboxSelection = {
              id: entry.id,
              kind: conversationKind(entry),
            };
            return (
              <Link
                key={entry.id}
                className={`messenger-conversation ${active?.id === entry.id ? 'is-selected' : ''}`}
                to={inboxUrl(next)}
                aria-current={active?.id === entry.id ? 'page' : undefined}
                onClick={
                  compact
                    ? (event) => {
                        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                          return;
                        event.preventDefault();
                        setAssistantOpen(false);
                        onSelect(next);
                      }
                    : () => setAssistantOpen(false)
                }
              >
                <UserAvatar
                  name={peer}
                  avatarPath={
                    isClient || entry.kind === 'studio_team' || entry.kind === 'project_group'
                      ? entry.providerAvatarPath
                      : entry.clientAvatarPath
                  }
                  className="messenger-avatar"
                />
                <span className="messenger-conversation-copy">
                  <span className="messenger-conversation-name">
                    {entry.projectTitle ?? peer}
                    {entry.kind === 'project_group' && (
                      <small>
                        {t.workspaceUi.projectGroup} · {entry.studioName ?? t.messaging.personal}
                      </small>
                    )}
                    {(entry.projectTitle || entry.canReplyAsStudio) && (
                      <small>{entry.studioId ? entry.providerName : peer}</small>
                    )}
                  </span>
                  {entry.latestMessageAt && (
                    <time className="messenger-conversation-time" dateTime={entry.latestMessageAt}>
                      {dateTime(entry.latestMessageAt)}
                    </time>
                  )}
                </span>
                {entry.latestIncomingMessageId &&
                  seen[entry.id] !== entry.latestIncomingMessageId && (
                    <span className="message-unread-dot" aria-label={t.messaging.unreadMessages} />
                  )}
              </Link>
            );
          })}
          {workspaceLinks.map((project) => (
            <Link
              key={project.id}
              className="messenger-conversation"
              to={`/projects/${project.id}`}
              onClick={(event) => {
                if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
                  onOpenProject?.();
              }}
            >
              <UserAvatar name={project.title} className="messenger-avatar" />
              <span className="messenger-conversation-name">
                {project.title}
                <small>{t.messaging.openProject}</small>
              </span>
            </Link>
          ))}
        </nav>
      </aside>
      {showingAssistant ? (
        <AssistantThread
          onBack={compact ? () => setAssistantOpen(false) : undefined}
          onNavigate={onOpenProject}
        />
      ) : active ? (
        <Suspense
          fallback={
            <p className="loading" role="status">
              {t.pending}
            </p>
          }
        >
          <Thread
            key={active.id}
            conversation={active}
            userId={session.user.id}
            currentUserName={
              profile?.displayName ?? session.user.email?.split('@')[0] ?? t.messaging.you
            }
            currentUserAvatarPath={profile?.avatarPath}
            onBack={() => onSelect({ tab, showWorkList: work })}
          />
        </Suspense>
      ) : (
        <section className="messenger-empty-selection">
          <span className="messenger-empty-icon" aria-hidden="true">
            <span />
          </span>
          <p>{t.messaging.selectConversation}</p>
        </section>
      )}
    </div>
  );
}
