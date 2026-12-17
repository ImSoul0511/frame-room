import { useNavigate, useParams } from 'react-router-dom';
import { Action, Feedback } from '../../components/ui';
import { patch } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';

export function ProjectArchiveAction({ id, archived }: { id: string; archived: boolean }) {
  const t = useStrings();
  const navigate = useNavigate();
  const { studioId } = useParams();
  const change = useTask(async () => {
    const page = window.location.href;
    await patch(`/v1/creative-projects/${id}/archive`, { archived: !archived });
    if (window.location.href !== page) return;
    navigate(
      studioId
        ? `/studio/${studioId}?tab=projects${archived ? '' : '&archived=true'}`
        : archived
          ? '/projects'
          : '/projects?archived=true',
    );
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
