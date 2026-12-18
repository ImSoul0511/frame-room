import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useStrings } from '../lib/i18n';
import type { Image } from '../lib/types';
import './photo-viewer.css';

export function ExpandIcon({ collapse = false }: { collapse?: boolean }) {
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
  onMark,
  marks = [],
}: {
  photos: Pick<Image, 'url' | 'caption'>[];
  index: number;
  onChange: (index: number) => void;
  onClose: () => void;
  startFullscreen?: boolean;
  zoomable?: boolean;
  children?: ReactNode;
  onMark?: (point: { x: number; y: number }) => void;
  marks?: { x: number; y: number }[];
}) {
  const t = useStrings();
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const [expanded, setExpanded] = useState(startFullscreen);
  const [failed, setFailed] = useState<string>();
  const [zoom, setZoom] = useState(1);
  const [showMarks, setShowMarks] = useState(true);
  const pan = useRef<HTMLDivElement>(null);
  const zoomLevel = useRef(1);
  const canZoom = zoomable || Boolean(onMark);
  const photo = photos[index];
  const caption = photo.caption || t.profileUi.photo;
  const multiple = photos.length > 1;
  const move = (delta: number) => {
    zoomLevel.current = 1;
    setZoom(1);
    onChange((index + delta + photos.length) % photos.length);
  };
  useEffect(() => {
    const viewport = pan.current;
    if (!canZoom || !viewport) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const x = event.clientX - rect.left,
        y = event.clientY - rect.top;
      const previous = zoomLevel.current;
      const delta =
        event.deltaY *
        (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1);
      const next = Math.max(1, Math.min(8, previous * Math.exp(-delta * 0.002)));
      if (next === previous) return;
      const contentX = (viewport.scrollLeft + x) / previous,
        contentY = (viewport.scrollTop + y) / previous;
      zoomLevel.current = next;
      flushSync(() => setZoom(next));
      viewport.scrollLeft = contentX * next - x;
      viewport.scrollTop = contentY * next - y;
    };
    viewport.addEventListener('wheel', wheel, { passive: false });
    return () => viewport.removeEventListener('wheel', wheel);
  }, [canZoom, photo.url]);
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
      <div
        ref={stage}
        className="photo-viewer-stage"
        data-expanded={expanded}
        onTouchStart={(event) => {
          if (event.touches.length === 1)
            touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
          else touchStart.current = null;
        }}
        onTouchEnd={(event) => {
          const start = touchStart.current;
          touchStart.current = null;
          if (!start || !multiple || zoom !== 1 || event.changedTouches.length !== 1) return;
          const dx = event.changedTouches[0].clientX - start.x;
          const dy = event.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
        }}
      >
        <div className="photo-viewer-tools">
          {onMark && (
            <MarkerVisibilityButton visible={showMarks} onToggle={() => setShowMarks((v) => !v)} />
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
          onMark ? (
            <div ref={pan} className="photo-viewer-pan" key={photo.url}>
              <AnnotationCanvas
                photo={photo}
                zoom={zoom}
                marks={showMarks ? marks : []}
                onMark={onMark}
                onError={() => setFailed(photo.url)}
              />
            </div>
          ) : zoomable ? (
            <div ref={pan} className="photo-viewer-pan" key={photo.url}>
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

function AnnotationCanvas({
  photo,
  zoom,
  marks,
  onMark,
  onError,
}: {
  photo: Pick<Image, 'url' | 'caption'>;
  zoom: number;
  marks: { x: number; y: number }[];
  onMark: (point: { x: number; y: number }) => void;
  onError: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [ratio, setRatio] = useState(0);
  useLayoutEffect(() => {
    const node = box.current!;
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height }),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const width = ratio ? Math.min(size.width, size.height * ratio) : 0;
  const height = ratio ? width / ratio : 0;
  const left = (size.width - width) / 2,
    top = (size.height - height) / 2;
  return (
    <div
      ref={box}
      className="photo-viewer-annotation"
      style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }}
    >
      <img
        src={photo.url}
        alt={photo.caption ?? ''}
        draggable={false}
        onError={onError}
        onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
        onClick={(e) => {
          if (!width || !height) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const x = (e.clientX - rect.left - left) / width,
            y = (e.clientY - rect.top - top) / height;
          if (x >= 0 && x <= 1 && y >= 0 && y <= 1) onMark({ x, y });
        }}
      />
      {marks.map((mark, index) => (
        <span
          className="photo-viewer-annotation-pin"
          key={index}
          style={{ left: left + mark.x * width, top: top + mark.y * height }}
          aria-hidden="true"
        >
          {index + 1}
        </span>
      ))}
    </div>
  );
}

export function MarkerVisibilityButton({
  visible,
  onToggle,
}: {
  visible: boolean;
  onToggle: () => void;
}) {
  const t = useStrings();
  return (
    <button
      type="button"
      className="photo-expand marker-visibility"
      aria-label={visible ? t.workspaceUi.hideMarks : t.workspaceUi.showMarks}
      title={visible ? t.workspaceUi.hideMarks : t.workspaceUi.showMarks}
      aria-pressed={visible}
      onClick={onToggle}
    >
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
      >
        {visible ? (
          <>
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
          </>
        ) : (
          <>
            <path d="m3 3 18 18M10.6 5.1 12 5c6.5 0 10 7 10 7a22 22 0 0 1-3.1 4.1M6.1 6.1A22 22 0 0 0 2 12s3.5 7 10 7a12 12 0 0 0 5.1-1.2" />
            <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
          </>
        )}
      </svg>
    </button>
  );
}
