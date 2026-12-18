import { useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, patch, dateTime, RequestError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Studio, Member } from '../../lib/types';
import { Action, Feedback, QueryState, Modal, Select, Field } from '../../components/ui';
import { UserAvatar } from '../../components/UserAvatar';
import { PhotographerForm } from '../catalog/ProviderForms';
import { StudioInvite } from './StudioInvite';
import './studio-membership.css';

type Invitation = Pick<Member, 'displayName' | 'userName' | 'avatarPath' | 'role'> & {
  id: string;
  createdAt: string;
  status: 'pending' | 'accepted' | 'declined' | 'revoked';
};
type Change =
  | { person: Member; action: 'promote' | 'demote' | 'remove' }
  | { person: Invitation; action: 'revoke' };

function Overflow({ name, children }: { name: string; children: ReactNode }) {
  const t = useStrings();
  const menu = useRef<HTMLDetailsElement>(null);
  const collapse = () => {
    if (menu.current) menu.current.open = false;
  };
  return (
    <details
      className="studio-overflow"
      ref={menu}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) collapse();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          collapse();
          menu.current?.querySelector('summary')?.focus();
        }
      }}
    >
      <summary aria-label={t.membership.actions.replace('{name}', name)}>•••</summary>
      <div onClick={collapse}>{children}</div>
    </details>
  );
}

export function StudioTeam({ studio }: { studio: Studio }) {
  const t = useStrings();
  const p = t.membership;
  const user = useAuth().session?.user.id;
  const client = useQueryClient();
  const base = '/v1/studios/' + studio.id;
  const team = useApi<Member[]>(base + '/team', true, 30000);
  const invitations = useApi<Invitation[]>(base + '/invitations', true, 30000);
  const [modal, setModal] = useState<'profile' | 'invite'>();
  const [change, setChange] = useState<Change>();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [notice, setNotice] = useState<'invited' | 'saved'>();
  const managers = team.data?.filter((m) => m.role === 'manager').length;
  const me = team.data?.find((m) => m.userId === user);
  const members = team.data?.filter(
    (m) =>
      (!role || m.role === role || (role === 'photographer' && m.photographerId)) &&
      (m.displayName + ' @' + m.userName).toLowerCase().includes(search.trim().toLowerCase()),
  );
  function updated(kind: 'invited' | 'saved') {
    setNotice(kind);
    setChange(undefined);
    setModal(undefined);
    void client.invalidateQueries({
      predicate: ({ queryKey: [key, actor, path] }) =>
        actor === user &&
        (key === 'profile' ||
          (key === 'api' &&
            [base + '/team', base + '/invitations', '/v1/me/studios'].includes(String(path))) ||
          (key === 'account-suggestions' && String(path).startsWith(base + '/invitable-members/'))),
    });
  }
  const actionName = (action: Change['action']) =>
    action === 'revoke' ? p.revoke : t.studio[action];
  const roleLabel = (role: Member['role']) =>
    role === 'manager' ? t.studio.manager : t.studio.member;
  return (
    <section className="studio-team">
      <div className="row between wrap">
        <h2>{t.studio.manageMembers}</h2>
        <Action
          onClick={() => {
            setNotice(undefined);
            setModal('invite');
          }}
        >
          {t.studio.invite}
        </Action>
      </div>
      <Feedback
        success={notice === 'invited' ? p.sentNotice : notice === 'saved' ? t.saved : null}
      />
      {me?.role === 'manager' && !me.photographerId && !team.error && (
        <div className="studio-role-summary">
          <h3>{t.workspaceUi.managerRoleTitle}</h3>
          <p className="muted">{t.workspaceUi.managerPhotographerMissing}</p>
          <Action secondary onClick={() => setModal('profile')}>
            {t.workspaceUi.createPhotographerProfile}
          </Action>
        </div>
      )}
      <div className="studio-team-filters">
        <Field label={p.search} value={search} onChange={setSearch} />
        <Select label={p.filter} value={role} onChange={setRole}>
          <option value="">{t.all}</option>
          <option value="manager">{t.studio.manager}</option>
          <option value="photographer">{t.studio.member}</option>
        </Select>
      </div>
      <QueryState query={team} empty={!members?.length} emptyMessage={p.noMembers} />
      {!team.error &&
        members?.map((m) => {
          const manager = m.role === 'manager';
          const self = m.userId === user;
          const canDemote = Boolean(m.photographerId) && managers !== 1;
          const pick = (action: 'promote' | 'demote' | 'remove') => {
            setNotice(undefined);
            setChange({ person: m, action });
          };
          return (
            <article className="studio-team-row" key={m.userId}>
              <UserAvatar name={m.displayName} avatarPath={m.avatarPath} />
              <div className="studio-team-identity">
                <strong>{m.displayName}</strong>
                {self && <span className="status">{t.messaging.you}</span>}
                <small>@{m.userName}</small>
              </div>
              <span className="studio-team-role">
                {manager && m.photographerId
                  ? t.workspaceUi.managerAndPhotographer
                  : roleLabel(m.role)}
              </span>
              {(!self || canDemote) && (
                <Overflow name={m.displayName}>
                  <button
                    type="button"
                    disabled={manager && !canDemote}
                    title={
                      manager && !m.photographerId
                        ? t.errors.photographer_profile_required
                        : undefined
                    }
                    onClick={() => pick(manager ? 'demote' : 'promote')}
                  >
                    {manager ? t.studio.demote : t.studio.promote}
                  </button>
                  {!self && (
                    <button
                      type="button"
                      disabled={manager && managers === 1}
                      onClick={() => pick('remove')}
                    >
                      {t.studio.remove}
                    </button>
                  )}
                </Overflow>
              )}
            </article>
          );
        })}
      {me?.role === 'manager' && managers === 1 && !team.error && (
        <p className="muted">{t.errors.last_manager_protected}</p>
      )}
      <h2>{p.sent}</h2>
      <QueryState query={invitations} empty={!invitations.data?.length} emptyMessage={p.empty} />
      {!invitations.error &&
        invitations.data?.map((i) => (
          <article className="studio-team-row" key={i.id}>
            <UserAvatar name={i.displayName} avatarPath={i.avatarPath} />
            <div className="studio-team-identity">
              <strong>{i.displayName}</strong>
              <small>
                @{i.userName} · {dateTime(i.createdAt)}
              </small>
            </div>
            <span className="studio-team-role">
              {roleLabel(i.role)} · {p[i.status]}
            </span>
            {i.status === 'pending' && (
              <Overflow name={i.displayName}>
                <button
                  type="button"
                  onClick={() => {
                    setNotice(undefined);
                    setChange({ person: i, action: 'revoke' });
                  }}
                >
                  {p.revoke}
                </button>
              </Overflow>
            )}
          </article>
        ))}
      {change && (
        <ConfirmChange
          change={change}
          base={base}
          title={actionName(change.action)}
          close={() => setChange(undefined)}
          done={() => updated('saved')}
        />
      )}
      {modal === 'invite' && (
        <StudioInvite
          studio={studio}
          close={() => setModal(undefined)}
          sent={() => updated('invited')}
        />
      )}
      {modal === 'profile' && !me?.photographerId && (
        <Modal title={t.workspaceUi.photographerProfileTitle} onClose={() => setModal(undefined)}>
          <PhotographerForm />
        </Modal>
      )}
    </section>
  );
}

function ConfirmChange({
  change,
  base,
  title,
  close,
  done,
}: {
  change: Change;
  base: string;
  title: string;
  close: () => void;
  done: () => void;
}) {
  const t = useStrings();
  const task = useTask(async () => {
    if (change.action === 'revoke')
      await patch('/v1/invitations/' + change.person.id, { status: 'revoked' });
    else {
      const path = base + '/members/' + change.person.userId;
      if (change.action === 'remove') await api(path, { method: 'DELETE' });
      else await patch(path, { role: change.action === 'promote' ? 'manager' : 'photographer' });
    }
    done();
  });
  const blocked =
    change.action === 'remove' &&
    task.error instanceof RequestError &&
    ['active_booking_assignments', 'active_assignment'].includes(task.error.reason);
  const affected = useApi<{ id: string; serviceName: string; scheduledStart: string }[]>(
    base +
      '/members/' +
      (change.action === 'remove' ? change.person.userId : '') +
      '/active-bookings',
    blocked,
  );
  return (
    <Modal title={title} onClose={close} closeDisabled={task.isPending}>
      <strong>
        {change.person.displayName} · @{change.person.userName}
      </strong>
      <p>{change.action === 'revoke' ? t.membership.revokeNote : t.membership[change.action]}</p>
      <Feedback error={task.error} />
      {blocked && (
        <>
          <QueryState query={affected} />
          {!affected.error &&
            affected.data?.map((b) => (
              <Link
                key={b.id}
                className="list-row"
                to={base.replace('/v1/studios/', '/studio/') + '/bookings/' + b.id}
              >
                {b.serviceName} · {dateTime(b.scheduledStart)}
              </Link>
            ))}
        </>
      )}
      <div className="row wrap">
        <Action secondary disabled={task.isPending} onClick={close}>
          {t.cancel}
        </Action>
        <Action pending={task.isPending} onClick={() => task.mutate()}>
          {title}
        </Action>
      </div>
    </Modal>
  );
}
