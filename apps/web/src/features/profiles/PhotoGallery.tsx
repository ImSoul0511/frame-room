import { useState } from 'react';
import { PhotoFields, type PhotoInfo } from '../catalog/PhotoFields';
import { Action, Feedback, Form, Modal } from '../../components/ui';
import { useStrings } from '../../lib/i18n';
import { ReportButton } from '../../pages/SettingsPage';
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
  const previous = () =>
    setSelected((value) => (value === null ? null : (value + photos.length - 1) % photos.length));
  const next = () => setSelected((value) => (value === null ? null : (value + 1) % photos.length));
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
      {current ? (
        <Modal
          title={editing ? t.portfolio.editPhoto : t.profileUi.gallery}
          onClose={() => setSelected(null)}
        >
          {editing ? (
            <EditPhoto key={current.id} photo={current} onDone={() => setEditing(false)} />
          ) : (
            <div
              className="photo-lightbox"
              onKeyDown={(event) => {
                if (event.key === 'ArrowLeft') previous();
                if (event.key === 'ArrowRight') next();
              }}
            >
              <div className="photo-lightbox-image" tabIndex={0}>
                <img src={current.url} alt={current.caption || t.profileUi.photo} />
                {current.caption ? <p className="media-card-caption">{current.caption}</p> : null}
              </div>
              <div className="row between wrap">
                <button className="text-button" onClick={previous}>
                  {t.profileUi.previous}
                </button>
                <span className="muted">
                  {(selected ?? 0) + 1} / {photos.length}
                </span>
                <button className="text-button" onClick={next}>
                  {t.profileUi.next}
                </button>
              </div>
              {canEdit ? (
                <>
                  <Action onClick={() => setEditing(true)}>{t.portfolio.editPhoto}</Action>
                  <Action
                    secondary
                    pending={remove.isPending}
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
                  </Action>
                </>
              ) : (
                <ReportButton targetType="portfolio_image" targetId={current.id} />
              )}
            </div>
          )}
        </Modal>
      ) : null}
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
  const changes = {
    ...(info.caption.trim() !== initial.caption && { caption: info.caption.trim() }),
    ...(info.provenance !== initial.provenance && { provenance: info.provenance }),
    ...(info.tagIds !== initial.tagIds && { tagIds: info.tagIds }),
  };
  const save = useTask(async () => {
    await patch(`/v1/portfolio-images/${photo.id}`, changes);
    onDone();
  });
  const disabled =
    !Object.keys(changes).length ||
    info.caption.trim().length > 300 ||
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
          onChange={(fields) => setInfo({ ...info, ...fields })}
        />
      </fieldset>
      <Feedback error={save.error} />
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
