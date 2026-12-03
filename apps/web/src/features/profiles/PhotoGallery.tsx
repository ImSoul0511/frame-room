import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Action, Feedback, Modal } from '../../components/ui';
import { useStrings } from '../../lib/i18n';
import { ReportButton } from '../../pages/SettingsPage';
import { PhotoDiscoveryGrid } from '../catalog/PhotoDiscoveryGrid';
import type { Image, Portfolio } from '../../lib/types';
import { api } from '../../lib/api';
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
  const client = useQueryClient();
  const remove = useTask(async (imageId: string) => {
    await api(`/v1/portfolio-images/${imageId}`, { method: 'DELETE' });
    setSelected(null);
    await client.invalidateQueries({ queryKey: ['api'] });
  });
  const current = selected === null ? null : photos[selected];
  const previous = () =>
    setSelected((value) => (value === null ? null : (value + photos.length - 1) % photos.length));
  const next = () => setSelected((value) => (value === null ? null : (value + 1) % photos.length));
  return (
    <>
      <PhotoDiscoveryGrid
        className="album-photo-grid"
        photos={photos.map((photo) => ({ ...photo, portfolioId: portfolio.id }))}
        onOpenPhoto={canEdit ? setSelected : undefined}
      />
      {current ? (
        <Modal title={t.profileUi.gallery} onClose={() => setSelected(null)}>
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
                <Feedback error={remove.error} />
                <Action
                  secondary
                  pending={remove.isPending}
                  onClick={() => remove.mutate(current.id)}
                >
                  {t.workspaceUi.deletePhoto}
                </Action>
              </>
            ) : (
              <ReportButton targetType="portfolio_image" targetId={current.id} />
            )}
          </div>
        </Modal>
      ) : null}
    </>
  );
}
