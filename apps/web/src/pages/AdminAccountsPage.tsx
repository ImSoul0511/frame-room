import { useState } from 'react';
import type { AdminAccount } from '@frameroom/shared';
import { AccountLookup } from '../components/AccountLookup';
import { Action, Feedback, Modal, QueryState } from '../components/ui';
import { api, patch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi, useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';

const path = '/v1/admin/accounts';
const candidates = '/v1/admin/account-candidates';

export function AdminAccountsPage() {
  const t = useStrings();
  const { admin } = t;
  const { session } = useAuth();
  const accounts = useApi<AdminAccount[]>(path);
  const [term, setTerm] = useState('');
  const [target, setTarget] = useState<AdminAccount>();
  const [role, setRole] = useState<AdminAccount['role']>('admin_viewer');
  const change = useTask(async (account: AdminAccount) => {
    await patch(`${path}/${account.id}`, { expectedRole: account.role, role });
    setTarget(undefined);
    setTerm('');
  });
  const open = (account: AdminAccount, next: AdminAccount['role']) => {
    change.reset();
    setRole(next);
    setTarget(account);
  };
  const title =
    role === null ? admin.removeAccess : target?.role ? admin.changeAccess : admin.addAdmin;
  return (
    <div className="admin-accounts">
      <section>
        <h2>{admin.addAdmin}</h2>
        <p className="muted">{t.adminAuth.eligibility}</p>
        <AccountLookup<AdminAccount>
          label={t.project.memberLookup}
          scope={candidates}
          value={term}
          onChange={setTerm}
          onSelect={(account) => open(account, 'admin_viewer')}
          search={(term, signal) =>
            api<AdminAccount[]>(candidates, {
              method: 'POST',
              body: JSON.stringify({ term }),
              signal,
            })
          }
          emptyMessage={admin.noCandidates}
        />
        <Feedback success={change.isSuccess ? admin.updated : null} />
      </section>
      <section>
        <h2>{admin.administrators}</h2>
        <QueryState query={accounts} />
        {accounts.data?.map((account) => (
          <div className="list-row wrap" key={account.id}>
            <div className="admin-identity">
              <strong>{account.displayName}</strong>
              <span className="muted">@{account.userName}</span>
            </div>
            <span className="admin-role">
              {account.role === 'system_admin' ? admin.fullAccess : admin.viewOnly}
            </span>
            {account.id === session?.user.id ? (
              <span className="muted">{admin.self}</span>
            ) : (
              <div className="row wrap">
                <Action secondary onClick={() => open(account, account.role)}>
                  {admin.changeAccess}
                </Action>
                <button type="button" className="text-button" onClick={() => open(account, null)}>
                  {admin.removeAccess}
                </button>
              </div>
            )}
          </div>
        ))}
      </section>
      {target && (
        <Modal title={title} onClose={() => setTarget(undefined)} closeDisabled={change.isPending}>
          <div className="admin-role-form">
            <strong>
              {target.displayName} · @{target.userName}
            </strong>
            {role === null ? (
              <p>{t.adminAuth.revoke}</p>
            ) : (
              <fieldset disabled={change.isPending}>
                <legend>{admin.accessLevel}</legend>
                {!target.role && <p>{t.adminAuth.grant}</p>}
                {(['admin_viewer', 'system_admin'] as const).map((value) => (
                  <label key={value} className="checkbox-row">
                    <input
                      type="radio"
                      name="admin-role"
                      checked={role === value}
                      onChange={() => setRole(value)}
                    />
                    {value === 'system_admin' ? admin.fullAccess : admin.viewOnly}
                  </label>
                ))}
                <p className="muted">
                  {role === 'system_admin' ? admin.grantHint : admin.viewHint}
                </p>
              </fieldset>
            )}
            <Feedback error={change.error} />
            <div className="row wrap">
              <Action
                disabled={role === target.role}
                pending={change.isPending}
                onClick={() => change.mutate(target)}
              >
                {target.role && role ? t.save : title}
              </Action>
              <Action secondary disabled={change.isPending} onClick={() => setTarget(undefined)}>
                {t.cancel}
              </Action>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
