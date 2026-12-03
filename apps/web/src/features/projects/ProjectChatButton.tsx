import { Action, Feedback } from '../../components/ui';
import { useApi } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { openChat } from '../messaging/inbox-data';
import type { Conversation } from '../messaging/types';

export function ProjectChatButton({ projectId }: { projectId: string }) {
  const t = useStrings();
  const query = useApi<Conversation[]>(`/v1/project-conversations?project=${projectId}`);
  const conversation = query.data?.[0];
  return (
    <div>
      <Action
        secondary
        disabled={!conversation}
        onClick={() => openChat({ id: conversation?.id, kind: 'project' })}
      >
        {t.project.messages}
      </Action>
      {!query.isPending && !query.error && !conversation ? (
        <p className="muted">{t.project.messagesAfterConfirmation}</p>
      ) : null}
      <Feedback error={query.error} />
    </div>
  );
}
