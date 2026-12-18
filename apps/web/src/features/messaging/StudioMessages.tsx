import { useSearchParams } from 'react-router-dom';
import { QueryState } from '../../components/ui';
import { UserAvatar } from '../../components/UserAvatar';
import { useAuth } from '../../lib/auth';
import { useStrings } from '../../lib/i18n';
import type { Studio } from '../../lib/types';
import { ConversationThread } from './ConversationThread';
import { useInboxConversations } from './inbox-data';
import './messaging.css';

export function StudioMessages({ studio }: { studio: Studio }) {
  const t = useStrings();
  const { session, profile } = useAuth();
  const [params, setParams] = useSearchParams();
  const project = params.get('project');
  const booking = params.get('booking');
  const conversation = params.get('conversation');
  const manager = studio.role === 'manager';
  const team = useInboxConversations(`/v1/team-conversations?studioId=${studio.id}`);
  const roomPath = `/v1/project-conversations?studioId=${studio.id}`;
  const rooms = useInboxConversations(roomPath);
  const selectedRoom = useInboxConversations(
    `${roomPath}&project=${encodeURIComponent(project ?? '')}`,
    Boolean(project),
  );
  const directPath = `/v1/conversations?scope=direct&studio=${studio.id}`;
  const clients = useInboxConversations(directPath, manager);
  const lookupClient = Boolean(
    manager &&
    !project &&
    conversation &&
    [clients, team, rooms].every(
      (query) => query.isSuccess && !query.data.some((item) => item.id === conversation),
    ),
  );
  const selectedClient = useInboxConversations(
    `${directPath}&id=${encodeURIComponent(conversation ?? '')}`,
    lookupClient,
  );
  const queries = manager ? [team, rooms, clients] : [team, rooms];
  if (project) queries.push(selectedRoom);
  if (lookupClient) queries.push(selectedClient);
  const entries = [
    ...(team.isSuccess ? team.data : []),
    ...(rooms.isSuccess ? rooms.data : []),
    ...(project && selectedRoom.isSuccess
      ? (selectedRoom.data ?? []).filter(
          (room) => !rooms.data?.some((other) => other.id === room.id),
        )
      : []),
    ...(manager && clients.isSuccess ? clients.data.filter((item) => item.canReplyAsStudio) : []),
    ...(lookupClient && selectedClient.isSuccess
      ? selectedClient.data.filter((item) => item.canReplyAsStudio)
      : []),
  ].filter(
    (item) =>
      (item.studioId ?? item.projectStudioId) === studio.id && item.clientId !== session?.user.id,
  );
  const active = entries.find((item) =>
    project
      ? item.bookingId && item.projectId === project && (!booking || booking === item.bookingId)
      : item.id === conversation,
  );
  return (
    <div className={`messenger-layout ${active ? 'has-active-conversation' : ''}`}>
      <aside className="messenger-sidebar">
        <header className="messenger-sidebar-header">
          <h2>{t.workspaceUi.messages}</h2>
        </header>
        {queries.map((query, index) => query.error && <QueryState key={index} query={query} />)}
        {!active && (project || conversation) && queries.every((query) => query.isSuccess) ? (
          <p className="inbox-list-empty" role="alert">
            {t.errors.not_found}
          </p>
        ) : (
          !entries.length &&
          queries.every((query) => query.isSuccess) && (
            <p className="inbox-list-empty">{t.messaging.noStudioConversations}</p>
          )
        )}
        {queries.some((query) => query.isPending) && <p role="status">{t.pending}</p>}
        <nav className="messenger-conversations" aria-label={t.messaging.conversations}>
          {entries.map((item) => {
            const name = item.title || item.projectTitle || item.clientName || item.providerName;
            return (
              <button
                type="button"
                className="messenger-conversation"
                key={item.id}
                aria-current={active?.id === item.id ? 'page' : undefined}
                onClick={() =>
                  setParams(
                    item.bookingId && item.projectId
                      ? { tab: 'messages', project: item.projectId, booking: item.bookingId }
                      : { tab: 'messages', conversation: item.id },
                  )
                }
              >
                <UserAvatar
                  name={name}
                  avatarPath={
                    item.kind === 'studio_team' ? item.providerAvatarPath : item.clientAvatarPath
                  }
                  className="messenger-avatar"
                />
                <span className="messenger-conversation-name">
                  {name}
                  <small>
                    {item.canReplyAsStudio
                      ? t.messaging.studioInbox
                      : item.bookingId
                        ? t.booking.title
                        : item.kind === 'project_group'
                          ? t.workspaceUi.projectGroup
                          : t.messaging.workGroups}
                  </small>
                </span>
              </button>
            );
          })}
        </nav>
      </aside>
      {active && session ? (
        <ConversationThread
          key={active.id}
          conversation={active}
          userId={session.user.id}
          currentUserName={profile?.displayName ?? t.messaging.you}
          currentUserAvatarPath={profile?.avatarPath}
          onBack={() => setParams({ tab: 'messages' })}
        />
      ) : (
        <div className="messenger-empty-selection">{t.messaging.conversations}</div>
      )}
    </div>
  );
}
