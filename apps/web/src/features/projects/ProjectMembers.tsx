import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProjectMember, ProjectMemberCandidate } from '@frameroom/shared';
import { api, post } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { Action, Feedback, Form, Modal, QueryState } from '../../components/ui';
import { AccountLookup } from '../../components/AccountLookup';
import { UserAvatar } from '../../components/UserAvatar';
import { loadSessionClient } from '../../lib/session-client';

export function ProjectMembers({
  projectId,
  canManage,
  locked = false,
  compact = false,
}: {
  projectId: string;
  canManage: boolean;
  locked?: boolean;
  compact?: boolean;
}) {
  const t = useStrings();
  const { session } = useAuth();
  const client = useQueryClient();
  const path = `/v1/creative-projects/${projectId}/members`;
  const candidatePath = `/v1/creative-projects/${projectId}/member-candidates`;
  const queryKey = ['api', session?.user.id ?? 'public', path];
  const members = useApi<ProjectMember[]>(path, true, 30_000);
  const memberIds = [...new Set(members.data?.map(({ userId }) => userId))].sort();
  const avatars = useQuery({
    queryKey: [...queryKey, 'avatars', memberIds],
    enabled: Boolean(session && memberIds.length),
    staleTime: 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const supabase = await loadSessionClient();
      if (!supabase) return new Map<string, string>();
      const { data, error } = await supabase
        .from('profiles')
        .select('id, avatar_path')
        .in('id', memberIds)
        .abortSignal(signal);
      if (error) throw error;
      return new Map<string, string>(
        data.flatMap(({ id, avatar_path }) => (avatar_path ? [[id, avatar_path]] : [])),
      );
    },
  });
  const [showForm, setShowForm] = useState(!compact);
  const [account, setAccount] = useState('');
  const [selectedId, setSelectedId] = useState<string>();
  const [memberToRemove, setMemberToRemove] = useState<ProjectMember>();
  const add = useTask(async (userId: string) => {
    const member = await post<ProjectMember>(path, { userId });
    client.setQueryData<ProjectMember[]>(queryKey, (current) =>
      current ? [...current.filter((item) => item.userId !== member.userId), member] : [member],
    );
    setAccount('');
    setSelectedId(undefined);
    await client.invalidateQueries({
      predicate: ({ queryKey }) => String(queryKey[2]).startsWith('/v1/creative-projects'),
    });
  });
  const remove = useTask(async (member: ProjectMember) => {
    await api(`${path}/${member.userId}`, { method: 'DELETE' });
    client.setQueryData<ProjectMember[]>(queryKey, (current) =>
      current?.filter((item) => item.userId !== member.userId),
    );
    setMemberToRemove(undefined);
    await client.invalidateQueries({
      predicate: ({ queryKey }) => String(queryKey[2]).startsWith('/v1/creative-projects'),
    });
  });
  return (
    <section className="panel project-members">
      <div className="project-members-heading">
        <h2>{t.project.members}</h2>
        {compact && canManage && !locked ? (
          <button
            className="button-link"
            type="button"
            aria-expanded={showForm}
            onClick={() => setShowForm((visible) => !visible)}
          >
            {showForm ? t.cancel : t.project.addMember}
          </button>
        ) : null}
      </div>
      {!locked && (!compact || showForm) ? (
        <p className="muted">{canManage ? t.project.membersHint : t.project.memberAccess}</p>
      ) : null}
      {canManage && !locked && showForm ? (
        <Form
          onSubmit={() => {
            if (selectedId && !add.isPending) add.mutate(selectedId);
          }}
        >
          <AccountLookup<ProjectMemberCandidate & { id: string }>
            label={t.project.memberLookup}
            required
            value={account}
            onChange={(value) => {
              setAccount(value);
              setSelectedId(undefined);
              add.reset();
            }}
            onSelect={(candidate) => {
              setSelectedId(candidate.userId);
              setAccount(`${candidate.displayName} · @${candidate.userName}`);
            }}
            scope={candidatePath}
            search={async (term, signal) => {
              const matches = await api<ProjectMemberCandidate[]>(candidatePath, {
                method: 'POST',
                body: JSON.stringify({ term }),
                signal,
              });
              return matches.map((candidate) => ({ ...candidate, id: candidate.userId }));
            }}
            emptyMessage={t.project.noMemberCandidates}
            selected={Boolean(selectedId)}
            disabled={add.isPending}
          />
          <Action type="submit" pending={add.isPending} disabled={!selectedId}>
            {t.project.addMember}
          </Action>
          <Feedback error={add.error} success={add.isSuccess ? t.project.memberAdded : null} />
        </Form>
      ) : null}
      <QueryState query={members} empty={members.data?.length === 0} />
      <ul className="project-member-list">
        {members.data?.map((member) => (
          <li key={member.userId} className="list-row project-member">
            <UserAvatar
              className="project-avatar"
              name={member.displayName}
              avatarPath={avatars.data?.get(member.userId)}
            />
            <div className="project-member-identity">
              <strong>{member.displayName}</strong>
              <span className="project-handle">@{member.userName}</span>
            </div>
            <div className="project-member-actions">
              <span>
                {member.role === 'owner'
                  ? t.project.owner
                  : member.role === 'manager'
                    ? t.studio.manager
                    : member.role === 'pending'
                      ? t.project.pendingInvite
                      : t.project.member}
              </span>
              {canManage && (member.role === 'member' || member.role === 'pending') ? (
                <Action
                  secondary
                  disabled={remove.isPending}
                  onClick={() => {
                    remove.reset();
                    setMemberToRemove(member);
                  }}
                >
                  {member.role === 'pending' ? t.project.revoke : t.project.removeMember}
                </Action>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {memberToRemove ? (
        <Modal
          title={memberToRemove.role === 'pending' ? t.project.revoke : t.project.removeMember}
          onClose={() => {
            if (!remove.isPending) setMemberToRemove(undefined);
          }}
        >
          <p>
            {(memberToRemove.role === 'pending'
              ? t.project.revokeConfirm
              : t.project.removeMemberConfirm
            ).replace('{name}', memberToRemove.displayName)}
          </p>
          {locked && memberToRemove.role === 'member' && <p>{t.project.removed}</p>}
          <Feedback error={remove.error} />
          <div className="row wrap">
            <Action pending={remove.isPending} onClick={() => remove.mutate(memberToRemove)}>
              {memberToRemove.role === 'pending' ? t.project.revoke : t.project.removeMember}
            </Action>
            <Action
              secondary
              disabled={remove.isPending}
              onClick={() => setMemberToRemove(undefined)}
            >
              {t.cancel}
            </Action>
          </div>
        </Modal>
      ) : null}
    </section>
  );
}
