import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { refreshPortfolio } from '../catalog/photo-batch';
import {
  clearPhotoFieldErrors,
  isPhotoCaptionTooLong,
  photoSubmitError,
} from '../catalog/photo-metadata';
import { PhotoFields, type PhotoInfo } from '../catalog/PhotoFields';
import { Action, Feedback, Form, Modal } from '../../components/ui';
import { useStrings } from '../../lib/i18n';
import { PortfolioViewer } from '../catalog/PortfolioViewer';
import { PhotoDiscoveryGrid } from '../catalog/PhotoDiscoveryGrid';
import { PortfolioPhotoCarousel } from '../catalog/PortfolioPhotoCarousel';
import type { Image, Portfolio } from '../../lib/types';
import { api, patch, post } from '../../lib/api';
import { useTask } from '../../lib/hooks';

export function PhotoGallery({
  photos,
  portfolio,
  canEdit = false,
  carousel = false,
}: {
  photos: Image[];
  portfolio: Portfolio;
  canEdit?: boolean;
  carousel?: boolean;
}) {
  const t = useStrings();
  const client = useQueryClient();
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const historyOpen = useRef(false);
  useEffect(() => {
    const closeOnBack = () => {
      if (historyOpen.current) {
        historyOpen.current = false;
        setSelected(null);
      }
    };
    window.addEventListener('popstate', closeOnBack);
    return () => window.removeEventListener('popstate', closeOnBack);
  }, []);
  const photoUrl = (index: number) =>
    `/portfolios/${portfolio.id}/photos/${photos[index].id}${window.location.search}`;
  const closeViewer = () => {
    if (historyOpen.current) {
      historyOpen.current = false;
      window.history.back();
    }
    setSelected(null);
  };
  const remove = useTask(async (imageId: string) => {
    await api(`/v1/portfolio-images/${imageId}`, { method: 'DELETE' });
    await refreshPortfolio(client, portfolio.id);
    setSelected(null);
  });
  const cover = useTask(async (imageId: string) => {
    await post(`/v1/portfolio-images/${imageId}/cover`, {});
    await refreshPortfolio(client, portfolio.id);
    setSelected(null);
  });
  const move = useTask(async (input: { id: string; direction: 'earlier' | 'later' }) => {
    await post(`/v1/portfolio-images/${input.id}/move`, { direction: input.direction });
    await refreshPortfolio(client, portfolio.id);
    setSelected(null);
  });
  const current = selected === null || remove.isPending ? null : photos[selected];
  function openPhoto(index: number, edit = false) {
    remove.reset();
    setEditing(edit);
    if (!canEdit) {
      const state = window.history.state ?? {};
      window.history.pushState({ ...state, idx: (state.idx ?? 0) + 1 }, '', photoUrl(index));
      historyOpen.current = true;
    }
    setSelected(index);
  }
  return (
    <>
      {carousel ? (
        <PortfolioPhotoCarousel
          photos={photos}
          onOpen={(index) => openPhoto(index, canEdit)}
          onExpand={(index) => openPhoto(index)}
        />
      ) : (
        <PhotoDiscoveryGrid
          className={`album-photo-grid album-photo-count-${Math.min(photos.length, 5)}`}
          photos={photos.map((photo) => ({ ...photo, portfolioId: portfolio.id }))}
          onOpenPhoto={openPhoto}
        />
      )}
      {current &&
        selected !== null &&
        (editing ? (
          <Modal title={t.portfolio.editPhoto} onClose={() => setEditing(false)}>
            <EditPhoto key={current.id} photo={current} onDone={() => setEditing(false)} />
          </Modal>
        ) : (
          <PortfolioViewer
            album={portfolio}
            onEdit={canEdit ? () => setEditing(true) : undefined}
            photos={photos}
            index={selected}
            onChange={(index) => {
              if (historyOpen.current)
                window.history.replaceState(window.history.state, '', photoUrl(index));
              setSelected(index);
            }}
            onClose={closeViewer}
          >
            {canEdit && (
              <>
                <button
                  type="button"
                  disabled={cover.isPending || move.isPending}
                  onClick={() => cover.mutate(current.id)}
                >
                  {t.site.useCover}
                </button>
                <button
                  type="button"
                  disabled={selected === 0 || move.isPending || cover.isPending}
                  onClick={() => move.mutate({ id: current.id, direction: 'earlier' })}
                >
                  {t.site.movePhotoEarlier}
                </button>
                <button
                  type="button"
                  disabled={selected === photos.length - 1 || move.isPending || cover.isPending}
                  onClick={() => move.mutate({ id: current.id, direction: 'later' })}
                >
                  {t.site.movePhotoLater}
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
              </>
            )}
          </PortfolioViewer>
        ))}
      <Feedback error={remove.error} />
      <Feedback error={cover.error} />
      <Feedback error={move.error} />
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
