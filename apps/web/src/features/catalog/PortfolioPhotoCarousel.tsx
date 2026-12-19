import { useEffect, useRef, useState } from 'react';
import { ExpandPhoto } from '../../components/PhotoViewer';
import { useStrings } from '../../lib/i18n';
import type { Image } from '../../lib/types';
import './album-photo-carousel.css';

export function PortfolioPhotoCarousel({
  photos,
  onOpen,
  onExpand,
}: {
  photos: Image[];
  onOpen: (index: number) => void;
  onExpand: (index: number) => void;
}) {
  const t = useStrings();
  const [activeId, setActiveId] = useState(photos[0]?.id);
  const strip = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const index = Math.max(
    0,
    photos.findIndex((photo) => photo.id === activeId),
  );
  const photo = photos[index];
  useEffect(() => {
    const container = strip.current;
    const thumb = container?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (container && thumb)
      container.scrollTo({
        left: thumb.offsetLeft - (container.clientWidth - thumb.clientWidth) / 2,
        behavior: 'smooth',
      });
  }, [photo?.id]);
  function move(delta: number) {
    const next = photos[index + delta];
    if (next) setActiveId(next.id);
  }
  if (!photo) return null;
  return (
    <section
      className="album-photo-carousel"
      aria-label={t.profileUi.gallery}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          move(-1);
        }
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          move(1);
        }
      }}
    >
      <div
        className="album-photo-stage"
        onTouchStart={(event) => {
          touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
        }}
        onTouchEnd={(event) => {
          const start = touch.current;
          touch.current = null;
          if (!start) return;
          const dx = event.changedTouches[0].clientX - start.x;
          const dy = event.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 2) move(dx < 0 ? 1 : -1);
        }}
      >
        <div className="album-photo-frame">
          <button
            type="button"
            className="album-photo-edit"
            onClick={() => onOpen(index)}
            aria-label={t.portfolio.editPhoto + ': ' + t.profileUi.photo + ' ' + (index + 1)}
          >
            <img
              key={photo.id}
              src={photo.url}
              alt={photo.caption || t.profileUi.photo + ' ' + (index + 1)}
            />
          </button>
          <ExpandPhoto onClick={() => onExpand(index)} caption={photo.caption} />
        </div>
      </div>
      <div className="album-photo-navigation">
        <button
          type="button"
          className="album-photo-arrow"
          aria-label={t.profileUi.previous}
          disabled={index === 0}
          onClick={() => move(-1)}
        >
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="m15 5-7 7 7 7" />
          </svg>
        </button>
        <div className="album-photo-strip" ref={strip}>
          <div className="album-photo-thumbs">
            {photos.map((item, position) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === photo.id}
                aria-label={t.profileUi.photo + ' ' + (position + 1)}
                onClick={() => setActiveId(item.id)}
              >
                <img src={item.thumbnailUrl || item.url} alt="" loading="lazy" />
                <span>{position + 1}</span>
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className="album-photo-arrow"
          aria-label={t.profileUi.next}
          disabled={index === photos.length - 1}
          onClick={() => move(1)}
        >
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="m9 5 7 7-7 7" />
          </svg>
        </button>
      </div>
      <small className="album-photo-counter" aria-live="polite">
        {index + 1} / {photos.length}
      </small>
    </section>
  );
}
