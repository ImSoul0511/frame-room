import { useEffect, useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { defaultUploadInputLimit, type Profile } from '@frameroom/shared';
import { UserAvatar } from '../../components/UserAvatar';
import { Feedback, Modal } from '../../components/ui';
import { patch, profileImageUrl, upload } from '../../lib/api';
import { useTask, type TaskPreview } from '../../lib/hooks';
import { entity } from '../../lib/optimistic-helpers';
import { useStrings } from '../../lib/i18n';
import { AvatarCropDialog } from './AvatarCropDialog';

export function AvatarEditor({
  profile,
  className,
  labeled = false,
}: {
  profile: Profile;
  className: string;
  labeled?: boolean;
}) {
  const client = useQueryClient();
  const current = profileImageUrl('avatars', profile.avatarPath);
  return (
    <div className={labeled ? 'settings-media-item' : 'editable-avatar'}>
      <UserAvatar
        name={profile.displayName}
        avatarPath={profile.avatarPath}
        className={className}
      />
      <PhotoEditButton
        kind="avatar"
        labeled={labeled}
        current={current}
        preview={(file) => {
          const url = URL.createObjectURL(file);
          return {
            update: (path, data) =>
              path === '/v1/me' && data ? { ...entity(data), avatarPath: url } : data,
            cleanup: () => URL.revokeObjectURL(url),
          };
        }}
        onSave={async (file) => {
          const { storagePath } = await upload(file, 'avatars');
          await client.cancelQueries({ queryKey: ['profile', profile.id] });
          const updated = await patch<Profile>('/v1/me/avatar', { avatarPath: storagePath });
          client.setQueryData(['profile', profile.id], updated);
          await Promise.all(
            ['conversation', 'people-search'].map((key) =>
              client.invalidateQueries({ queryKey: [key] }),
            ),
          );
        }}
      />
    </div>
  );
}

export function PhotoEditButton({
  kind,
  current,
  onSave,
  preview,
  labeled = false,
}: {
  kind: 'avatar' | 'cover';
  current?: string;
  onSave: (file: File) => Promise<void>;
  preview?: TaskPreview<File>;
  labeled?: boolean;
}) {
  const t = useStrings();
  const input = useRef<HTMLInputElement>(null);
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [viewing, setViewing] = useState(false);
  const [source, setSource] = useState<{ url: string; owned?: boolean }>();
  const [invalid, setInvalid] = useState(false);
  const save = useTask(onSave, { preview });
  const avatar = kind === 'avatar';
  const title = avatar ? t.profileUi.editAvatar : t.profileUi.changeCover;
  const triggerLabel = labeled && avatar ? t.profileUi.changeAvatar : title;
  const viewLabel = avatar ? t.profileUi.viewAvatar : t.profileUi.viewCover;
  const chooseLabel = avatar ? t.profileUi.chooseAvatar : t.profileUi.chooseCover;
  useEffect(
    () => () => {
      if (source?.owned) URL.revokeObjectURL(source.url);
    },
    [source],
  );
  const close = () => {
    setViewing(false);
    setSource(undefined);
    setInvalid(false);
  };
  const apply = (file: File) => {
    save.mutate(file, { onSuccess: close });
  };
  const fileInput = (
    <input
      type="file"
      accept="image/jpeg,image/png,image/webp"
      hidden
      ref={input}
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        save.reset();
        if (
          !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
          file.size > defaultUploadInputLimit
        ) {
          setInvalid(true);
          return;
        }
        setInvalid(false);
        setSource({ url: URL.createObjectURL(file), owned: true });
      }}
    />
  );
  return (
    <>
      <button
        className={`${labeled ? 'settings-button' : 'photo-edit-pencil'} photo-edit-${kind}`}
        ref={trigger}
        popoverTarget={menuId}
        disabled={save.isPending}
        type="button"
        aria-label={triggerLabel}
        title={triggerLabel}
        onClick={() => {
          save.reset();
        }}
      >
        {labeled ? (
          triggerLabel
        ) : (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m4 16-1 5 5-1L20 8a2.8 2.8 0 0 0-4-4L4 16Z M14 6l4 4" />
          </svg>
        )}
      </button>
      {fileInput}

      <div
        className="photo-dropdown"
        id={menuId}
        popover="auto"
        ref={menu}
        role="group"
        aria-label={triggerLabel}
      >
        <button
          type="button"
          disabled={!current}
          onClick={() => {
            menu.current?.hidePopover();
            setViewing(true);
          }}
        >
          {viewLabel}
        </button>
        {!avatar && current && (
          <button
            type="button"
            onClick={() => {
              menu.current?.hidePopover();
              setInvalid(false);
              setSource({ url: current });
            }}
          >
            {t.profileUi.cropSavedCover}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            menu.current?.hidePopover();
            input.current?.click();
          }}
        >
          {chooseLabel}
        </button>
      </div>
      {viewing && current && (
        <Modal title={viewLabel} onClose={close}>
          <img className="avatar-full-preview" src={current} alt={viewLabel} />
        </Modal>
      )}
      {source && (
        <AvatarCropDialog
          key={source.url}
          kind={kind}
          source={source.url}
          busy={save.isPending}
          uploadError={save.error}
          onClose={close}
          onApply={apply}
          onReplace={() => input.current?.click()}
        />
      )}
      {invalid && <Feedback error={new Error(t.profileUi.avatarInvalid)} />}
    </>
  );
}
