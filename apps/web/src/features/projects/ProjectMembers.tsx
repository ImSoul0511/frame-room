import { Link } from 'react-router-dom';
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

function memberKey(member: ProjectMemberCandidate) {
  return member.providerType === 'studio' ? 'studio:' + member.providerId : member.userId;
}

export function ProjectMembers({
  canBook = false,
  projectId,
  canManage,
  locked = false,
  compact = false,
}: {
  canBook?: boolean;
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
  const memberIds = [
    ...new Set(
      members.data?.filter((m) => m.providerType !== 'studio').map(({ userId }) => userId),
    ),
  ].sort();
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
  const [account, setAccount] = useState('');
  const [selected, setSelected] = useState<ProjectMemberCandidate>();
  const [memberToRemove, setMemberToRemove] = useState<ProjectMember>();
  const add = useTask(async (candidate: ProjectMemberCandidate) => {
    const member = await post<ProjectMember>(
      path,
      candidate.providerType === 'studio'
        ? { studioId: candidate.providerId }
        : { userId: candidate.userId },
    );
    client.setQueryData<ProjectMember[]>(queryKey, (current) =>
      current
        ? [...current.filter((item) => memberKey(item) !== memberKey(member)), member]
        : [member],
    );
    setAccount('');
    setSelected(undefined);
    await client.invalidateQueries({
      predicate: ({ queryKey }) => String(queryKey[2]).startsWith('/v1/creative-projects'),
    });
  });
  const remove = useTask(async (member: ProjectMember) => {
    await api(
      member.providerType === 'studio'
        ? `/v1/creative-projects/${projectId}/studios/${member.providerId}`
        : `${path}/${member.userId}`,
      { method: 'DELETE' },
    );
    client.setQueryData<ProjectMember[]>(queryKey, (current) =>
      current?.filter((item) => memberKey(item) !== memberKey(member)),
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
      </div>
      {!locked && !compact ? (
        <p className="muted">{canManage ? t.project.membersHint : t.project.memberAccess}</p>
      ) : null}
      {!compact && canManage && !locked ? (
        <Form
          onSubmit={() => {
            if (selected && !add.isPending) add.mutate(selected);
          }}
        >
          <AccountLookup<ProjectMemberCandidate & { id: string }>
            label={t.project.memberLookup}
            required
            value={account}
            onChange={(value) => {
              setAccount(value);
              setSelected(undefined);
              add.reset();
            }}
            onSelect={(candidate) => {
              setSelected(candidate);
              setAccount(
                candidate.userName
                  ? `${candidate.displayName} · @${candidate.userName}`
                  : candidate.displayName,
              );
            }}
            scope={candidatePath}
            search={async (term, signal) => {
              const matches = await api<ProjectMemberCandidate[]>(candidatePath, {
                method: 'POST',
                body: JSON.stringify({ term }),
                signal,
              });
              return matches.map((candidate) => ({
                ...candidate,
                id: memberKey(candidate),
                subtitle: candidate.providerType === 'studio' ? 'Studio' : undefined,
                displayName: candidate.providerType
                  ? candidate.displayName +
                    ' · ' +
                    (candidate.providerType === 'studio' ? 'Studio' : t.project.photoLabel)
                  : candidate.displayName,
              }));
            }}
            emptyMessage={t.project.noMemberCandidates}
            selected={Boolean(selected)}
            disabled={add.isPending}
          />
          <Action type="submit" pending={add.isPending} disabled={!selected}>
            {t.project.addMember}
          </Action>
          <Feedback error={add.error} success={add.isSuccess ? t.project.memberAdded : null} />
        </Form>
      ) : null}
      <QueryState query={members} empty={members.data?.length === 0} />
      {members.data && (
        <div className="project-member-list">
          {([true, false] as const).map((providers) => {
            const group = members.data.filter((m) => Boolean(m.providerType) === providers);
            return (
              <section key={String(providers)} className="project-team">
                <h3>
                  {providers ? t.project.providersHeading : t.project.clientsHeading}{' '}
                  <small>({group.length})</small>
                </h3>
                {!group.length && (
                  <p className="muted">
                    {providers ? t.project.providerEmpty : t.project.clientEmpty}
                  </p>
                )}
                <ul>
                  {group.map((member) => {
                    const studio = member.providerType === 'studio';
                    const pending = member.role === 'pending';
                    const profile =
                      member.providerId && member.available && member.providerType
                        ? `/providers/${member.providerType}/${member.providerId}${canBook && !pending ? '?project=' + projectId : ''}`
                        : null;
                    const identity = (
                      <>
                        <UserAvatar
                          className="project-avatar"
                          name={member.displayName}
                          avatarPath={studio ? undefined : avatars.data?.get(member.userId)}
                        />
                        <span className="project-member-identity">
                          <strong>{member.displayName}</strong>
                          <span className="project-handle">
                            {studio
                              ? 'Studio' + (member.userName ? ' · @' + member.userName : '')
                              : (providers ? t.project.photoLabel + ' · ' : '') +
                                '@' +
                                member.userName}
                          </span>
                          {providers && !member.available && !pending && (
                            <small>{t.project.unavailable}</small>
                          )}
                        </span>
                      </>
                    );
                    return (
                      <li key={memberKey(member)} className="list-row project-member">
                        {profile ? (
                          <Link
                            className="project-identity"
                            to={profile}
                            aria-label={t.project.viewProvider + ' · ' + member.displayName}
                          >
                            {identity}
                          </Link>
                        ) : (
                          identity
                        )}
                        <div className="project-member-actions">
                          {pending || !providers ? (
                            <span>
                              {pending
                                ? t.project.pendingInvite
                                : member.role === 'owner'
                                  ? t.project.owner
                                  : member.role === 'manager'
                                    ? t.studio.manager
                                    : t.project.member}
                            </span>
                          ) : null}
                          {!compact && profile && canBook && !pending && (
                            <Link className="button-link" to={profile + '&tab=services'}>
                              {t.project.choosePackage}
                            </Link>
                          )}
                          {!compact &&
                            canManage &&
                            (!studio || !locked) &&
                            (member.role === 'member' || pending) && (
                              <Action
                                secondary
                                disabled={remove.isPending}
                                onClick={() => {
                                  remove.reset();
                                  setMemberToRemove(member);
                                }}
                              >
                                {pending ? t.project.revoke : t.project.removeMember}
                              </Action>
                            )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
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
