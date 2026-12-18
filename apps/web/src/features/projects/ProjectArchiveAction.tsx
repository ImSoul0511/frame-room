import { useNavigate, useParams } from 'react-router-dom';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Action, Feedback, Modal } from '../../components/ui';
import { patch } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';

export function ProjectArchiveAction({ id, archived }: { id: string; archived: boolean }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const t = useStrings();
  const navigate = useNavigate();
  const { studioId } = useParams();
  const change = useTask(async () => {
    const page = window.location.href;
    await patch(`/v1/creative-projects/${id}/archive`, { archived: !archived });
    await client.invalidateQueries({
      predicate: ({ queryKey }) => String(queryKey[2]).startsWith('/v1/creative-projects'),
    });
    setOpen(false);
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
      <Action
        secondary
        pending={change.isPending}
        onClick={() => {
          change.reset();
          setOpen(true);
        }}
      >
        {archived ? t.project.restore : t.project.archive}
      </Action>
      {open && (
        <Modal
          title={archived ? t.project.restore : t.project.archive}
          onClose={() => !change.isPending && setOpen(false)}
        >
          <p>{archived ? t.project.restoreDescription : t.project.archiveDescription}</p>
          <Feedback error={change.error} />
          <div className="row wrap">
            <Action pending={change.isPending} onClick={() => change.mutate()}>
              {archived ? t.project.restore : t.project.archive}
            </Action>
            <Action secondary disabled={change.isPending} onClick={() => setOpen(false)}>
              {t.cancel}
            </Action>
          </div>
        </Modal>
      )}
    </>
  );
}
