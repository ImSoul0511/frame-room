import { useNavigate } from 'react-router-dom';
import { Action, Feedback } from '../../components/ui';
import { patch } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';

export function ProjectArchiveAction({ id, archived }: { id: string; archived: boolean }) {
  const t = useStrings();
  const navigate = useNavigate();
  const change = useTask(async () => {
    await patch(`/v1/creative-projects/${id}/archive`, { archived: !archived });
    navigate(archived ? '/projects' : '/projects?archived=true');
  });
  return (
    <>
      <Action secondary={archived} pending={change.isPending} onClick={() => change.mutate()}>
        {archived ? t.project.restore : t.project.archive}
      </Action>
      <Feedback error={change.error} />
    </>
  );
}
