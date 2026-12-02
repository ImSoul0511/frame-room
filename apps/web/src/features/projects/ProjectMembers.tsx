import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { projectMemberInputSchema, type ProjectMember } from '@frameroom/shared';
import { api, post } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { Action, Feedback, Field, Form, Modal, QueryState } from '../../components/ui';

export function ProjectMembers({
  projectId,
  canManage,
}: {
  projectId: string;
  canManage: boolean;
}) {
  const t = useStrings();
  const { session } = useAuth();
  const client = useQueryClient();
  const path = `/v1/creative-projects/${projectId}/members`;
  const queryKey = ['api', session?.user.id ?? 'public', path];
  const members = useApi<ProjectMember[]>(path);
  const [userName, setUserName] = useState('');
  const [fieldError, setFieldError] = useState<string>();
  const [memberToRemove, setMemberToRemove] = useState<ProjectMember>();
  const add = useTask(async (name: string) => {
    const member = await post<ProjectMember>(path, { userName: name });
    client.setQueryData<ProjectMember[]>(queryKey, (current) =>
      current ? [...current.filter((item) => item.userId !== member.userId), member] : [member],
    );
    setUserName('');
    await client.invalidateQueries({ queryKey });
  });
  const remove = useTask(async (member: ProjectMember) => {
    await api(`${path}/${member.userId}`, { method: 'DELETE' });
    client.setQueryData<ProjectMember[]>(queryKey, (current) =>
      current?.filter((item) => item.userId !== member.userId),
    );
    setMemberToRemove(undefined);
    await client.invalidateQueries({ queryKey });
  });
  return (
    <section className="panel project-members">
      <h2>{t.project.members}</h2>
      <p className="muted">{canManage ? t.project.membersHint : t.project.memberAccess}</p>
      {canManage ? (
        <Form
          noValidate
          onSubmit={() => {
            if (add.isPending) return;
            const result = projectMemberInputSchema.safeParse({
              userName: userName.trim().replace(/^@/, ''),
            });
            if (!result.success) {
              setFieldError(t.project.memberUserNameInvalid);
              return;
            }
            setFieldError(undefined);
            add.mutate(result.data.userName);
          }}
        >
          <Field
            label={t.project.memberUserName}
            placeholder={t.project.memberUserNamePlaceholder}
            value={userName}
            onChange={(value) => {
              setUserName(value);
              setFieldError(undefined);
              add.reset();
            }}
            autoComplete="off"
            disabled={add.isPending}
            error={fieldError}
          />
          <Action type="submit" pending={add.isPending} disabled={!userName.trim()}>
            {t.project.addMember}
          </Action>
          <Feedback error={add.error} success={add.isSuccess ? t.project.memberAdded : null} />
        </Form>
      ) : null}
      <QueryState query={members} />
      <ul className="project-member-list">
        {members.data?.map((member) => (
          <li key={member.userId} className="list-row project-member">
            <div className="project-member-identity">
              <strong>{member.displayName}</strong>
              <span className="muted">@{member.userName}</span>
            </div>
            <div className="row wrap project-member-actions">
              <span>{member.role === 'owner' ? t.project.owner : t.project.member}</span>
              {canManage && member.role !== 'owner' ? (
                <Action
                  secondary
                  disabled={remove.isPending}
                  onClick={() => {
                    remove.reset();
                    setMemberToRemove(member);
                  }}
                >
                  {t.project.removeMember}
                </Action>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {memberToRemove ? (
        <Modal
          title={t.project.removeMember}
          onClose={() => {
            if (!remove.isPending) setMemberToRemove(undefined);
          }}
        >
          <p>{t.project.removeMemberConfirm.replace('{name}', memberToRemove.displayName)}</p>
          <Feedback error={remove.error} />
          <div className="row wrap">
            <Action pending={remove.isPending} onClick={() => remove.mutate(memberToRemove)}>
              {t.project.removeMember}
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
