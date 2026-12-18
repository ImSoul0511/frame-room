import { coverFrameStyle } from '../catalog/cover-frame';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Studio, ProviderDetail } from '../../lib/types';
import { profileImageUrl } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { Feedback } from '../../components/ui';
import { UserAvatar } from '../../components/UserAvatar';
import { StudioProfilePhoto } from './StudioProfilePhoto';

export function StudioProfileHeader({ studio }: { studio: Studio }) {
  const t = useStrings();
  const detail = useApi<ProviderDetail>(`/v1/studios/${studio.id}`);
  const [failedCover, setFailedCover] = useState<string>();
  const coverPath = detail.data?.coverPath;
  const customCover = profileImageUrl('profile-covers', coverPath);
  const cover = customCover && customCover !== failedCover ? customCover : null;
  const editable = studio.role === 'manager';

  return (
    <div className="studio-profile-header account-overview">
      <div className="account-portrait">
        <div
          className={`profile-cover ${cover ? 'profile-cover-custom' : 'profile-cover-empty'}`}
          style={cover ? coverFrameStyle : undefined}
        >
          {cover ? (
            <img src={cover} alt="" onError={() => setFailedCover(cover)} />
          ) : (
            <span aria-hidden="true">FrameRoom.</span>
          )}
          <span className="profile-kind">{t.explore.studio}</span>
          {editable ? (
            <StudioProfilePhoto
              studioId={studio.id}
              name={studio.name}
              kind="cover"
              storagePath={coverPath}
            />
          ) : null}
        </div>
        <header className="profile-identity">
          {editable ? (
            <StudioProfilePhoto
              studioId={studio.id}
              name={studio.name}
              kind="avatar"
              storagePath={detail.data?.avatarPath}
            />
          ) : (
            <UserAvatar
              name={studio.name}
              avatarPath={detail.data?.avatarPath}
              className="profile-monogram"
            />
          )}
          <div className="profile-name">
            <p className="eyebrow">{studio.city || t.eyebrow}</p>
            <h2>{studio.name}</h2>
            {studio.userName && (
              <p className="muted" style={{ overflowWrap: 'anywhere' }}>
                @{studio.userName}
              </p>
            )}
            <div className="profile-tags">
              {studio.genres?.map((genre) => (
                <span className="card-tag" key={genre}>
                  {t.genreLabels[genre as keyof typeof t.genreLabels] ?? genre}
                </span>
              ))}
            </div>
            {studio.description ? <p className="studio-profile-bio">{studio.description}</p> : null}
          </div>
          <Link
            target="_blank"
            rel="noopener noreferrer"
            className="button-link"
            to={`/providers/studio/${studio.userName ?? studio.id}`}
          >
            {t.studio.preview} ↗
          </Link>
        </header>
      </div>
      <Feedback error={detail.error} />
    </div>
  );
}
