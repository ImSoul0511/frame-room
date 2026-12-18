import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useStrings } from '../lib/i18n';
import type { Image } from '../lib/types';
import './photo-viewer.css';

function ExpandIcon({ collapse = false }: { collapse?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d={collapse ? 'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6' : 'M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6'}
      />
    </svg>
  );
}

export function ExpandPhoto({ onClick, caption }: { onClick: () => void; caption: string }) {
  const t = useStrings();
  return (
    <button
      type="button"
      className="photo-expand"
      title={t.site.fullscreen}
      aria-label={[t.site.fullscreen, caption].filter(Boolean).join(' · ')}
      onClick={() => flushSync(onClick)}
    >
      <ExpandIcon />
    </button>
  );
}

export function PhotoViewer({
  photos,
  index,
  onChange,
  onClose,
  startFullscreen = false,
  zoomable = false,
  children,
}: {
  photos: Pick<Image, 'url' | 'caption'>[];
  index: number;
  onChange: (index: number) => void;
  onClose: () => void;
  startFullscreen?: boolean;
  zoomable?: boolean;
  children?: ReactNode;
}) {
  const t = useStrings();
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(startFullscreen);
  const [failed, setFailed] = useState<string>();
  const [zoom, setZoom] = useState(1);
  const photo = photos[index];
  const caption = photo.caption || t.profileUi.photo;
  const multiple = photos.length > 1;
  const move = (delta: number) => {
    setZoom(1);
    onChange((index + delta + photos.length) % photos.length);
  };
  const toggleScreen = () => {
    if (!expanded) void stage.current?.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement === stage.current) void document.exitFullscreen();
    setExpanded(!expanded);
  };
  useLayoutEffect(() => {
    const modal = dialog.current!;
    const canvas = stage.current!;
    modal.showModal();
    // A native dialog cannot itself enter fullscreen. Keep the viewport viewer
    // usable on browsers that do not allow fullscreen on its content either.
    if (startFullscreen && document.fullscreenEnabled && navigator.userActivation?.isActive) {
      void canvas.requestFullscreen().catch(() => {});
    }
    const sync = () => setExpanded(document.fullscreenElement === canvas);
    canvas.addEventListener('fullscreenchange', sync);
    return () => {
      canvas.removeEventListener('fullscreenchange', sync);
      modal.close();
    };
  }, [startFullscreen]);
  useEffect(() => {
    if (!expanded) return;
    const canvas = stage.current!;
    let timer: number;
    const reveal = () => {
      canvas.removeAttribute('data-idle');
      window.clearTimeout(timer);
      timer = window.setTimeout(() => canvas.setAttribute('data-idle', ''), 2500);
    };
    reveal();
    canvas.addEventListener('pointermove', reveal);
    canvas.addEventListener('pointerdown', reveal);
    canvas.addEventListener('keydown', reveal);
    canvas.addEventListener('focusin', reveal);
    return () => {
      window.clearTimeout(timer);
      canvas.removeAttribute('data-idle');
      canvas.removeEventListener('pointermove', reveal);
      canvas.removeEventListener('pointerdown', reveal);
      canvas.removeEventListener('keydown', reveal);
      canvas.removeEventListener('focusin', reveal);
    };
  }, [expanded]);
  const expandLabel = expanded ? t.site.exitFullscreen : t.site.fullscreen;
  return (
    <dialog
      className="photo-viewer"
      ref={dialog}
      aria-label={t.profileUi.gallery}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (multiple && event.key === 'ArrowLeft') move(-1);
        if (multiple && event.key === 'ArrowRight') move(1);
      }}
    >
      <div ref={stage} className="photo-viewer-stage" data-expanded={expanded}>
        <div className="photo-viewer-tools">
          {zoomable && (
            <>
              <button
                type="button"
                disabled={zoom === 1}
                aria-label={t.profileUi.avatarZoom + ' −'}
                onClick={() => setZoom(zoom - 1)}
              >
                −
              </button>
              <span>{zoom}×</span>
              <button
                type="button"
                disabled={zoom === 4}
                aria-label={t.profileUi.avatarZoom + ' +'}
                onClick={() => setZoom(zoom + 1)}
              >
                +
              </button>
            </>
          )}
          <button type="button" aria-label={expandLabel} title={expandLabel} onClick={toggleScreen}>
            <ExpandIcon collapse={expanded} />
          </button>
          <button type="button" aria-label={t.close} title={t.close} onClick={onClose}>
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <path d="m5 5 14 14M5 19 19 5" />
            </svg>
          </button>
        </div>
        {photo.url && failed !== photo.url ? (
          zoomable ? (
            <div className="photo-viewer-pan" key={photo.url}>
              <img
                style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }}
                src={photo.url}
                alt={caption}
                onError={() => setFailed(photo.url)}
              />
            </div>
          ) : (
            <img
              key={photo.url}
              src={photo.url}
              alt={caption}
              onError={() => setFailed(photo.url)}
            />
          )
        ) : (
          <div role="status">
            {t.discovery.noImage}{' '}
            <button type="button" onClick={() => setFailed(undefined)}>
              {t.retry}
            </button>
          </div>
        )}
        {multiple && (
          <>
            <button
              type="button"
              className="viewer-previous"
              aria-label={t.profileUi.previous}
              onClick={() => move(-1)}
            >
              <svg
                aria-hidden="true"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="m15 5-7 7 7 7" />
              </svg>
            </button>
            <button
              type="button"
              className="viewer-next"
              aria-label={t.profileUi.next}
              onClick={() => move(1)}
            >
              <svg
                aria-hidden="true"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="m9 5 7 7-7 7" />
              </svg>
            </button>
          </>
        )}
        <div className="photo-viewer-bar">
          <span aria-live="polite" title={caption}>
            {multiple && (
              <b>
                {index + 1} / {photos.length}
              </b>
            )}
            {caption}
          </span>
          {children}
        </div>
      </div>
    </dialog>
  );
}
