import { useState, useRef } from 'react';
import { FittedImage } from '../../components/FittedImage';
import { Modal, Select } from '../../components/ui';
import { useStrings } from '../../lib/i18n';
import type { Image } from '../../lib/types';

export function PhotoComparison({
  photos,
  initialPhotoId,
  selected,
  onPick,
  canPick,
  onClose,
}: {
  photos: Image[];
  initialPhotoId?: string;
  selected: string[];
  onPick?: (id: string, checked: boolean) => void;
  canPick: (id: string) => boolean;
  onClose: () => void;
}) {
  const t = useStrings();
  const [first, setFirst] = useState(initialPhotoId ?? photos[0].id);
  const [second, setSecond] = useState(photos.find((photo) => photo.id !== first)!.id);
  const [zoom, setZoom] = useState(1);
  const frames = useRef<(HTMLDivElement | null)[]>([]);
  const switchPhoto = (target: number) => {
    if (target === visible) return;
    const current = frames.current[visible];
    const x = current
      ? current.scrollLeft / Math.max(1, current.scrollWidth - current.clientWidth)
      : 0;
    const y = current
      ? current.scrollTop / Math.max(1, current.scrollHeight - current.clientHeight)
      : 0;
    setVisible(target);
    requestAnimationFrame(() => {
      const next = frames.current[target];
      if (next)
        next.scrollTo(
          x * (next.scrollWidth - next.clientWidth),
          y * (next.scrollHeight - next.clientHeight),
        );
    });
  };
  const [visible, setVisible] = useState(0);
  const left = photos.find((photo) => photo.id === first) ?? photos[0];
  const right =
    photos.find((photo) => photo.id === second && photo.id !== left.id) ??
    photos.find((photo) => photo.id !== left.id)!;
  return (
    <Modal title={t.workspaceUi.comparePhotos} onClose={onClose}>
      <div className="photo-comparison">
        <div className="row wrap photo-comparison-tools">
          <div className="photo-comparison-switch">
            {[t.workspaceUi.firstPhoto, t.workspaceUi.secondPhoto].map((label, index) => (
              <button
                key={index}
                type="button"
                className={visible === index ? 'chip selected' : 'chip'}
                aria-pressed={visible === index}
                onClick={() => switchPhoto(index)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="row">
            {t.workspaceUi.photoZoom}
            <input
              type="range"
              min={1}
              max={3}
              step={0.25}
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
            />
          </label>
        </div>
        <div className="photo-comparison-grid">
          {[left, right].map((photo, index) => (
            <section key={index} className={index === visible ? 'photo-comparison-active' : ''}>
              <Select
                label={index === 0 ? t.workspaceUi.firstPhoto : t.workspaceUi.secondPhoto}
                value={photo.id}
                onChange={index === 0 ? setFirst : setSecond}
              >
                {photos.map((candidate, position) => (
                  <option
                    key={candidate.id}
                    value={candidate.id}
                    disabled={candidate.id === (index === 0 ? right.id : left.id)}
                  >
                    {position + 1}. {candidate.caption || t.booking.gallery}
                  </option>
                ))}
              </Select>
              <div
                className="photo-comparison-frame"
                ref={(node) => {
                  frames.current[index] = node;
                }}
              >
                <FittedImage
                  src={photo.url}
                  alt={photo.caption || t.booking.gallery}
                  width={photo.width}
                  height={photo.height}
                  style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}
                />
              </div>
              {onPick ? (
                <button
                  type="button"
                  className="button-link photo-comparison-pick"
                  aria-pressed={selected.includes(photo.id)}
                  disabled={!canPick(photo.id)}
                  onClick={() => onPick(photo.id, !selected.includes(photo.id))}
                >
                  {selected.includes(photo.id)
                    ? t.workspaceUi.unselectPhoto
                    : t.workspaceUi.selectPhoto}
                </button>
              ) : null}
            </section>
          ))}
        </div>
      </div>
    </Modal>
  );
}
