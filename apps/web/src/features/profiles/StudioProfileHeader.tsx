import { useState } from 'react';
import type { Studio, ProviderDetail } from '../../lib/types';
import { profileImageUrl } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { QueryState } from '../../components/ui';
import { UserAvatar } from '../../components/UserAvatar';
import { coverFrameStyle } from '../catalog/cover-frame';
import { StudioProfilePhoto } from './StudioProfilePhoto';

export function StudioProfileHeader({ studio }: { studio: Studio }) {
  const t = useStrings();
  const detail = useApi<ProviderDetail>(`/v1/studios/${studio.id}`);
  const [failedCover, setFailedCover] = useState<string>();
  const coverPath = detail.data?.coverPath;
  const customCover = profileImageUrl('profile-covers', coverPath);
  const cover = customCover && customCover !== failedCover ? customCover : null;
  const editable = studio.role === 'manager';
  const avatarPath = detail.data?.avatarPath ?? studio.avatarPath;

  return (
    <div className="studio-profile-header settings-media">
      <div className="settings-media-grid">
        {editable ? (
          <StudioProfilePhoto
            studioId={studio.id}
            name={studio.name}
            kind="avatar"
            storagePath={avatarPath}
          />
        ) : (
          <UserAvatar name={studio.name} avatarPath={avatarPath} className="settings-avatar" />
        )}
        <div className="settings-media-item settings-cover-item">
          <div
            className={`settings-cover profile-cover ${cover ? 'profile-cover-custom' : 'profile-cover-empty'}`}
            style={coverFrameStyle}
            aria-label={cover ? t.site.cover : t.workspaceUi.noCover}
            role="img"
          >
            {cover ? (
              <img src={cover} alt="" onError={() => setFailedCover(cover)} />
            ) : (
              <span aria-hidden="true">FrameRoom.</span>
            )}
          </div>
          {editable && (
            <StudioProfilePhoto
              studioId={studio.id}
              name={studio.name}
              kind="cover"
              storagePath={coverPath}
            />
          )}
        </div>
      </div>
      <QueryState query={detail} />
    </div>
  );
}
