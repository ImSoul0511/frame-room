import { useQueryClient } from '@tanstack/react-query';
import { UserAvatar } from '../../components/UserAvatar';
import { patch, profileImageUrl, upload } from '../../lib/api';
import { PhotoEditButton } from '../catalog/AvatarEditor';

export function StudioProfilePhoto({
  studioId,
  name,
  kind,
  storagePath,
}: {
  studioId: string;
  name: string;
  kind: 'avatar' | 'cover';
  storagePath?: string | null;
}) {
  const client = useQueryClient();
  const bucket = kind === 'avatar' ? 'avatars' : 'profile-covers';
  const detailPath = `/v1/studios/${studioId}`;
  const current = profileImageUrl(bucket, storagePath);
  const edit = (
    <PhotoEditButton
      kind={kind}
      labeled
      current={current}
      onSave={async (file) => {
        const image = await upload(file, bucket, studioId);
        await patch(`${detailPath}/profile-images`, { kind, storagePath: image.storagePath });
        await client.invalidateQueries({
          predicate: ({ queryKey }) =>
            queryKey[0] === 'conversation' ||
            (typeof queryKey[2] === 'string' &&
              [
                detailPath,
                '/v1/studios/by-username',
                '/v1/me/studios',
                '/v1/explore',
                '/v1/studios',
                '/v1/conversations',
                '/v1/team-conversations',
              ].some((path) => queryKey[2] === path || String(queryKey[2]).startsWith(`${path}?`))),
        });
      }}
    />
  );
  return kind === 'cover' ? (
    edit
  ) : (
    <div className="settings-media-item">
      <UserAvatar name={name} avatarPath={storagePath} className="settings-avatar" />
      {edit}
    </div>
  );
}
