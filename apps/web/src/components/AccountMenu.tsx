import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../lib/hooks';
import { isOptimisticId } from '../lib/optimistic-cache';
import type { Studio } from '../lib/types';
import { Modal, QueryState } from './ui';
import './studio-workspace.css';
import { useStrings } from '../lib/i18n';
import { UserAvatar } from './UserAvatar';

export function AccountMenu({
  canSwitch,
  displayName,
  avatarPath,
  studioId,
}: {
  canSwitch: boolean;
  displayName: string;
  avatarPath?: string | null;
  studioId?: string;
}) {
  const t = useStrings();
  const [open, setOpen] = useState(false);
  const studios = useApi<Studio[]>('/v1/me/studios', canSwitch && (open || Boolean(studioId)));
  const current = studios.data?.find((studio) => studio.id === studioId);
  return (
    <div className="profile-switch">
      <Link
        className="avatar-trigger"
        to={studioId ? `/studio/${studioId}` : '/profile'}
        aria-label={current?.name ?? (studioId ? t.studioWorkspace : t.design.profile)}
      >
        <UserAvatar
          name={current?.name ?? displayName}
          avatarPath={current ? current.avatarPath : avatarPath}
          className="avatar"
        />
      </Link>
      {canSwitch && (
        <button
          type="button"
          className="switch-trigger"
          aria-label={t.switchProfile}
          title={t.switchProfile}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <path d="m4 6 4 4 4-4" />
          </svg>
        </button>
      )}
      {canSwitch && open && (
        <Modal title={t.switchProfile} onClose={() => setOpen(false)}>
          <nav className="switch-options" aria-label={t.switchProfile}>
            <Link
              to="/profile"
              aria-current={!studioId ? 'true' : undefined}
              onClick={() => setOpen(false)}
            >
              <UserAvatar name={displayName} avatarPath={avatarPath} />
              <span>
                <strong>{displayName}</strong>
                <small>{t.personalProfile}</small>
              </span>
            </Link>
            <h3>{t.studioList}</h3>
            <QueryState query={studios} />
            {studios.data
              ?.filter((studio) => !isOptimisticId(studio.id))
              .map((studio) => (
                <Link
                  key={studio.id}
                  to={`/studio/${studio.id}`}
                  aria-current={studio.id === studioId ? 'true' : undefined}
                  onClick={() => setOpen(false)}
                >
                  <UserAvatar name={studio.name} avatarPath={studio.avatarPath} />
                  <span>
                    <strong>{studio.name}</strong>
                    <small>
                      {studio.role === 'manager' ? t.studio.manager : t.studio.member}
                      {studio.userName && ` · @${studio.userName}`}
                    </small>
                  </span>
                </Link>
              ))}
            <Link to="/studio" onClick={() => setOpen(false)}>
              {t.studio.title} →
            </Link>
          </nav>
        </Modal>
      )}
    </div>
  );
}
