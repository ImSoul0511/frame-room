import { useState } from 'react';
import { FittedImage } from '../../components/FittedImage';
import { Action, Modal, Select } from '../../components/ui';
import { useStrings } from '../../lib/i18n';
import type { Image } from '../../lib/types';

export function PhotoComparison({
  photos,
  selected,
  onPick,
  canPick,
  onClose,
}: {
  photos: Image[];
  selected: string[];
  onPick?: (id: string, checked: boolean) => void;
  canPick: (id: string) => boolean;
  onClose: () => void;
}) {
  const t = useStrings();
  const [first, setFirst] = useState(photos[0].id);
  const [second, setSecond] = useState(photos[1].id);
  const [zoom, setZoom] = useState(1);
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
            <Action secondary onClick={() => setVisible(visible === 0 ? 1 : 0)}>
              {visible === 0 ? t.workspaceUi.secondPhoto : t.workspaceUi.firstPhoto}
            </Action>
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
              <div className="photo-comparison-frame">
                <FittedImage
                  src={photo.url}
                  alt={photo.caption || t.booking.gallery}
                  style={{ transform: `scale(${zoom})` }}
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
