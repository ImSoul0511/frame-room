import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { QueryState } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { Inbox } from '../features/messaging/Inbox';
import { inboxUrl, useInbox, type InboxSelection } from '../features/messaging/inbox-data';
import type { Conversation } from '../features/messaging/types';

export function MessagesPage() {
  const [params] = useSearchParams();
  if (params.get('project')) return <ProjectMessageRedirect projectId={params.get('project')!} />;
  const tab = params.get('tab');
  return (
    <DirectInbox
      selection={{
        id: params.get('room') ?? params.get('conversation') ?? undefined,
        kind: params.has('room') ? 'project' : undefined,
        tab:
          tab === 'team' || tab === 'projects' ? 'work' : tab === 'studio' ? 'studio' : 'personal',
        showWorkList: params.get('view') === 'list',
      }}
    />
  );
}

function DirectInbox({ selection }: { selection: InboxSelection }) {
  const { session } = useAuth();
  const list = useInbox(Boolean(session), selection);
  const navigate = useNavigate();
  return (
    <Inbox
      list={list}
      selection={selection}
      onSelect={(next, options) => navigate(inboxUrl(next), options)}
    />
  );
}

function ProjectMessageRedirect({ projectId }: { projectId: string }) {
  const [params] = useSearchParams();
  const booking = params.get('booking');
  const thread = useApi<Conversation[]>(`/v1/project-conversations?project=${projectId}`);
  if (!thread.data) return <QueryState query={thread} />;
  return (
    <Navigate
      replace
      to={inboxUrl({
        id: booking
          ? thread.data.find((item) => item.bookingId === booking)?.id
          : thread.data.length === 1
            ? thread.data[0].id
            : undefined,
        kind: 'project',
        showWorkList: true,
      })}
    />
  );
}
