import { useState } from 'react';
import {
  clearPhotoFieldErrors,
  isPhotoCaptionTooLong,
  photoSubmitError,
} from '../catalog/photo-metadata';
import { PhotoFields, type PhotoInfo } from '../catalog/PhotoFields';
import { Action, Feedback, Form, Modal } from '../../components/ui';
import { useStrings } from '../../lib/i18n';
import { PhotoViewer } from '../../components/PhotoViewer';
import { PhotoDiscoveryGrid } from '../catalog/PhotoDiscoveryGrid';
import type { Image, Portfolio } from '../../lib/types';
import { api, patch } from '../../lib/api';
import { useTask } from '../../lib/hooks';

export function PhotoGallery({
  photos,
  portfolio,
  canEdit = false,
}: {
  photos: Image[];
  portfolio: Portfolio;
  canEdit?: boolean;
}) {
  const t = useStrings();
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const remove = useTask(async (imageId: string) => {
    await api(`/v1/portfolio-images/${imageId}`, { method: 'DELETE' });
    setSelected(null);
  });
  const current = selected === null || remove.isPending ? null : photos[selected];
  return (
    <>
      <PhotoDiscoveryGrid
        className="album-photo-grid"
        photos={photos.map((photo) => ({ ...photo, portfolioId: portfolio.id }))}
        onOpenPhoto={
          canEdit
            ? (index) => {
                remove.reset();
                setEditing(false);
                setSelected(index);
              }
            : undefined
        }
      />
      {current &&
        selected !== null &&
        (editing ? (
          <Modal title={t.portfolio.editPhoto} onClose={() => setEditing(false)}>
            <EditPhoto key={current.id} photo={current} onDone={() => setEditing(false)} />
          </Modal>
        ) : (
          <PhotoViewer
            photos={photos}
            index={selected}
            onChange={setSelected}
            onClose={() => setSelected(null)}
          >
            <button type="button" onClick={() => setEditing(true)}>
              {t.portfolio.editPhoto}
            </button>
            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    `${t.workspaceUi.deletePhoto} · ${current.caption || t.profileUi.photo}?`,
                  )
                )
                  remove.mutate(current.id);
              }}
            >
              {t.workspaceUi.deletePhoto}
            </button>
          </PhotoViewer>
        ))}
      <Feedback error={remove.error} />
    </>
  );
}

function EditPhoto({ photo, onDone }: { photo: Image; onDone: () => void }) {
  const t = useStrings();
  const [initial] = useState<PhotoInfo>(() => ({
    caption: photo.caption,
    provenance: photo.provenance,
    tagIds: (photo.tags ?? [])
      .filter((tag) => !tag.assignmentSource || tag.assignmentSource === 'manual')
      .map((tag) => tag.id),
  }));
  const automatic = (photo.tags ?? [])
    .filter((tag) => tag.assignmentSource && tag.assignmentSource !== 'manual')
    .map((tag) => tag.id);
  const [info, setInfo] = useState(initial);
  const [error, setError] = useState<Error>();
  const changes = {
    ...(info.caption.trim() !== initial.caption && { caption: info.caption.trim() }),
    ...(info.provenance !== initial.provenance && { provenance: info.provenance }),
    ...(info.tagIds !== initial.tagIds && { tagIds: info.tagIds }),
  };
  const save = useTask(
    async () => {
      await patch(`/v1/portfolio-images/${photo.id}`, changes);
      onDone();
    },
    { onMutate: () => setError(undefined), onError: setError },
  );
  const disabled =
    !Object.keys(changes).length ||
    isPhotoCaptionTooLong(info.caption) ||
    (changes.tagIds && changes.tagIds.length > 20);
  return (
    <Form
      onSubmit={() => {
        if (!save.isPending && !disabled) save.mutate();
      }}
    >
      <img className="portfolio-edit-preview" src={photo.url} alt={initial.caption} />
      <fieldset className="photo-upload-fields" disabled={save.isPending}>
        <PhotoFields
          value={info}
          automatic={automatic}
          error={error}
          onChange={(fields) => {
            setInfo({ ...info, ...fields });
            setError((previous) => clearPhotoFieldErrors(previous, fields));
          }}
        />
      </fieldset>
      <Feedback error={photoSubmitError(error)} />
      <div className="row wrap">
        <Action type="submit" disabled={disabled} pending={save.isPending}>
          {t.save}
        </Action>
        <Action secondary onClick={onDone} disabled={save.isPending}>
          {t.cancel}
        </Action>
      </div>
    </Form>
  );
}
