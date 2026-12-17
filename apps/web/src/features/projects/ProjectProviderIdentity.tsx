import { Link, useParams } from 'react-router-dom';
import { UserAvatar } from '../../components/UserAvatar';
import { RequestError } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import type { ProviderDetail } from '../../lib/types';

export function ProjectProviderIdentity({
  id,
  name,
  type,
}: {
  id: string;
  name: string;
  type: 'photographer' | 'studio';
}) {
  const { studioId } = useParams();
  const plural = type === 'studio' ? 'studios' : 'photographers';
  const detail = useApi<ProviderDetail>(`/v1/${plural}/${id}`, true, undefined, 60_000);
  const userName = detail.data?.userName;
  const identifier = userName ?? id;
  const identity = (
    <>
      <UserAvatar name={name} avatarPath={detail.data?.avatarPath} className="project-avatar" />
      <span className="project-identity-copy">
        <strong>{name}</strong>
        {userName && <span className="project-handle">@{userName}</span>}
      </span>
    </>
  );

  if (detail.error instanceof RequestError && detail.error.status === 404) {
    return <span className="project-identity">{identity}</span>;
  }
  return (
    <Link
      target={studioId ? '_blank' : undefined}
      rel="noopener noreferrer"
      className="project-identity"
      to={`/providers/${type}/${encodeURIComponent(identifier)}`}
    >
      {identity}
    </Link>
  );
}
