import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Action, Feedback, Modal, QueryState } from '../../components/ui';
import { request, RequestError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Studio, Member } from '../../lib/types';

export function StudioMembership({ studio }: { studio: Studio }) {
  const t = useStrings();
  const { session } = useAuth();
  const user = session?.user.id;
  const navigate = useNavigate();
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const manager = studio.role === 'manager';
  const team = useApi<Member[]>('/v1/studios/' + studio.id + '/team', manager, 30000);
  const last = manager && team.data?.filter((m) => m.role === 'manager').length === 1;
  const leave = useTask(
    async () => {
      if (!user) return;
      // The membership must remain visible if the server rejects the operation.
      await request('/v1/studios/' + studio.id + '/members/' + user, { method: 'DELETE' });
      const key = ['api', user, '/v1/me/studios'];
      await client.cancelQueries({ queryKey: key });
      client.setQueryData<Studio[]>(key, (current) =>
        current?.filter((item) => item.id !== studio.id),
      );
      client.removeQueries({
        type: 'inactive',
        predicate: ({ queryKey: [kind, actor] }) =>
          actor === user &&
          (kind === 'api' || kind === 'account-suggestions' || kind === 'conversation'),
      });
      navigate('/studio', { replace: true });
      await client.invalidateQueries({
        predicate: ({ queryKey: [kind, actor] }) =>
          actor === user && (kind === 'profile' || kind === 'api' || kind === 'conversation'),
      });
    },
    {
      onError: (error) => {
        if (error instanceof RequestError && [403, 404].includes(error.status)) {
          void client.invalidateQueries({ queryKey: ['api', user, '/v1/me/studios'] });
        }
      },
    },
  );
  const assigned =
    leave.error instanceof RequestError &&
    ['active_assignment', 'active_booking_assignments'].includes(leave.error.reason);
  return (
    <section className="panel">
      <h2>{t.membership.title}</h2>
      <p className="muted">{t.membership.leaveNote}</p>
      {manager && <QueryState query={team} />}
      {last && <p role="status">{t.errors.last_manager_protected}</p>}
      <Action
        secondary
        disabled={!user || last || leave.isPending || (manager && !team.isSuccess)}
        onClick={() => {
          leave.reset();
          setConfirm(true);
        }}
      >
        {t.studio.leave}
      </Action>
      {confirm && (
        <Modal
          title={t.studio.leave}
          onClose={() => setConfirm(false)}
          closeDisabled={leave.isPending}
        >
          <strong>{studio.name}</strong>
          <p>{t.membership.leaveNote}</p>
          <p>{t.studio.leaveConfirm}</p>
          {assigned ? (
            <p role="alert">{t.membership.assigned}</p>
          ) : (
            <Feedback error={leave.error} />
          )}
          <div className="row wrap">
            <Action secondary disabled={leave.isPending} onClick={() => setConfirm(false)}>
              {t.cancel}
            </Action>
            <Action disabled={last} pending={leave.isPending} onClick={() => leave.mutate()}>
              {t.studio.leave}
            </Action>
          </div>
        </Modal>
      )}
    </section>
  );
}
