import { useState } from 'react';
import { lookupEmailSchema } from '@frameroom/shared';
import { api, post } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Studio, Member } from '../../lib/types';
import { Action, Form, Feedback, Modal, Select } from '../../components/ui';
import { AccountLookup } from '../../components/AccountLookup';
export function StudioInvite({
  studio,
  close,
  sent,
}: {
  studio: Studio;
  close: () => void;
  sent: () => void;
}) {
  const t = useStrings();
  const [inviteId, setInviteId] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<Member['role']>('photographer');
  const invitationSearch = '/v1/studios/' + studio.id + '/invitable-members';
  const invite = useTask(async () => {
    await post('/v1/studios/' + studio.id + '/invitations', { userId: inviteId, role });
    sent();
  });
  return (
    <Modal title={t.studio.invite} onClose={close} closeDisabled={invite.isPending}>
      <Form
        onSubmit={() => {
          if (inviteId && !invite.isPending) invite.mutate();
        }}
      >
        <fieldset className="studio-invite-fields" disabled={invite.isPending}>
          <Select
            label={t.studio.inviteRole}
            disabled={invite.isPending}
            value={role}
            onChange={(next) => {
              setRole(next as Member['role']);
              setInviteId('');
              setSearch('');
              invite.reset();
            }}
          >
            <option value="photographer">{t.studio.member}</option>
            <option value="manager">{t.studio.manager}</option>
          </Select>
          <AccountLookup
            label={t.studio.findAccount}
            required
            value={search}
            onChange={(value) => {
              setSearch(value);
              setInviteId('');
              invite.reset();
            }}
            onSelect={(candidate) => {
              setSearch(`${candidate.displayName} · @${candidate.userName}`);
              setInviteId(candidate.id);
            }}
            scope={`${invitationSearch}/${role}`}
            search={(term, signal) => {
              const email = lookupEmailSchema.safeParse(term);
              if (!email.success && term.length > 100) return Promise.resolve([]);
              return api<{ id: string; displayName: string; userName: string }[]>(
                email.success
                  ? invitationSearch
                  : `${invitationSearch}?${new URLSearchParams({ term, role })}`,
                email.success
                  ? {
                      signal,
                      method: 'POST',
                      body: JSON.stringify({ email: email.data, role }),
                    }
                  : { signal },
              );
            }}
            emptyMessage={t.studio.noInvitableAccounts}
            selected={Boolean(inviteId)}
            disabled={invite.isPending}
          />
        </fieldset>
        <Feedback error={invite.error} />
        <Action type="submit" pending={invite.isPending} disabled={!inviteId}>
          {t.studio.invite}
        </Action>
      </Form>
    </Modal>
  );
}
